import Foundation
import React
import StackshiftSupportCalls

@objc(StackshiftSupportCalls)
final class StackshiftSupportCallsModule: RCTEventEmitter {
  private static let eventName = "StackshiftSupportCallsEvent"
  private var sessions: [String: CallMediaSession] = [:]
  private var tokenRequests: [String: CheckedContinuation<String, Error>] = [:]
  private var headerRequests: [String: CheckedContinuation<[String: String], Never>] = [:]
  private var listening = false

  override static func requiresMainQueueSetup() -> Bool { true }
  override var methodQueue: DispatchQueue { .main }
  override func supportedEvents() -> [String] { [Self.eventName] }
  override func startObserving() { listening = true }
  override func stopObserving() { listening = false }

  private func emit(_ body: [String: Any]) {
    guard listening else { return }
    sendEvent(withName: Self.eventName, body: body)
  }

  private func run(
    _ resolve: @escaping RCTPromiseResolveBlock, _ reject: @escaping RCTPromiseRejectBlock,
    _ work: @escaping @MainActor () async throws -> Any?
  ) {
    Task { @MainActor in
      do {
        resolve(try await work() ?? NSNull())
      } catch let error as CallMediaError {
        reject(error.code, error.code, error)
      } catch {
        reject("request_failed", error.localizedDescription, error)
      }
    }
  }

  @MainActor
  private func requestToken(_ force: Bool) async throws -> String {
    try await withCheckedThrowingContinuation { continuation in
      let id = UUID().uuidString
      tokenRequests[id] = continuation
      emit(["kind": "accessToken", "requestId": id, "forceRefresh": force])
      if !listening {
        tokenRequests.removeValue(forKey: id)
        continuation.resume(throwing: CallMediaError.http(401, "session_required"))
      }
    }
  }

  @MainActor
  private func requestHeaders(_ key: String) async -> [String: String] {
    guard listening else { return [:] }
    let id = UUID().uuidString
    return await withCheckedContinuation { continuation in
      headerRequests[id] = continuation
      emit(["kind": "mediaHeaders", "requestId": id, "key": key])
      Task { @MainActor [weak self] in
        try? await Task.sleep(nanoseconds: 5_000_000_000)
        self?.headerRequests.removeValue(forKey: id)?.resume(returning: [:])
      }
    }
  }

  @objc func provideMediaHeaders(_ requestId: String, headers: NSDictionary?) {
    headerRequests.removeValue(forKey: requestId)?.resume(returning: headers as? [String: String] ?? [:])
  }

  @objc func provideAccessToken(_ requestId: String, token: String?) {
    guard let continuation = tokenRequests.removeValue(forKey: requestId) else { return }
    if let token, !token.isEmpty {
      continuation.resume(returning: token)
    } else {
      continuation.resume(throwing: CallMediaError.http(401, "session_required"))
    }
  }

  @objc func configure(
    _ options: NSDictionary, resolve: @escaping RCTPromiseResolveBlock, reject: @escaping RCTPromiseRejectBlock
  ) {
    run(resolve, reject) {
      guard let text = options["apiOrigin"] as? String, let origin = URL(string: text) else {
        throw CallMediaError.notConfigured
      }
      let auth = SupportCallsTokenAuth(
        apiOrigin: origin, pathPrefix: options["pathPrefix"] as? String ?? "/support/native/v1"
      ) { [weak self] force in
        guard let self else { throw CallMediaError.notConfigured }
        return try await self.requestToken(force)
      }
      let calls = SupportCalls.shared
      calls.configure(
        auth: auth,
        options: SupportCallsOptions(
          appID: options["appId"] as? String ?? Bundle.main.bundleIdentifier ?? "",
          voipPushEnabled: options["voipPushEnabled"] as? Bool ?? false,
          callKitAllowed: options["callKitAllowed"] as? Bool,
          displayName: options["displayName"] as? String))
      calls.onOpenCall = { [weak self] id in self?.emit(["kind": "openCall", "callId": id]) }
      calls.onCallEndedBySystem = { [weak self] id in self?.emit(["kind": "callEndedBySystem", "callId": id]) }
      return nil
    }
  }

  @objc func setAlertDeviceToken(
    _ token: String, resolve: @escaping RCTPromiseResolveBlock, reject: @escaping RCTPromiseRejectBlock
  ) {
    run(resolve, reject) {
      SupportCalls.shared.setAlertDeviceToken(hex: token)
      return nil
    }
  }

  @objc func capabilities(_ resolve: @escaping RCTPromiseResolveBlock, reject: @escaping RCTPromiseRejectBlock) {
    run(resolve, reject) { SupportCalls.shared.capabilities.body }
  }

  @objc func handlePush(
    _ data: NSDictionary, resolve: @escaping RCTPromiseResolveBlock, reject: @escaping RCTPromiseRejectBlock
  ) {
    run(resolve, reject) { SupportCalls.shared.handleNotification(data as? [AnyHashable: Any] ?? [:]) }
  }

  @objc func join(
    _ callId: String, deviceLabel: String?, resolve: @escaping RCTPromiseResolveBlock,
    reject: @escaping RCTPromiseRejectBlock
  ) {
    run(resolve, reject) {
      let join = try await SupportCalls.shared.join(callID: callId, deviceLabel: deviceLabel)
      return [
        "call": (try? JSONSerialization.jsonObject(with: join.call)) ?? [:],
        "media": [
          "provider": join.media.provider, "expires_at": join.media.expiresAt as Any,
          "payload": (try? JSONSerialization.jsonObject(with: join.media.payload)) ?? [:],
        ],
      ]
    }
  }

  @objc func decline(
    _ callId: String, resolve: @escaping RCTPromiseResolveBlock, reject: @escaping RCTPromiseRejectBlock
  ) {
    run(resolve, reject) {
      try await SupportCalls.shared.decline(callID: callId)
      return nil
    }
  }

  @objc func reportEnded(
    _ callId: String, resolve: @escaping RCTPromiseResolveBlock, reject: @escaping RCTPromiseRejectBlock
  ) {
    run(resolve, reject) {
      SupportCalls.shared.reportEnded(callID: callId)
      return nil
    }
  }

  @objc func start(
    _ join: NSDictionary, options: NSDictionary, resolve: @escaping RCTPromiseResolveBlock,
    reject: @escaping RCTPromiseRejectBlock
  ) {
    run(resolve, reject) { [weak self] in
      guard let self, let values = join as? [String: Any] else { throw CallMediaError.invalidJoin }
      let args = options as? [String: Any] ?? [:]
      let api = args["api"] as? [String: Any]
      let key = api?["headersKey"] as? String
      let session = try await CallMedia.start(
        join: try CallMediaJoin(dictionary: values),
        options: CallMediaOptions(
          inputDeviceID: args["inputDeviceId"] as? String, callID: args["callId"] as? String,
          api: (api?["baseUrl"] as? String).flatMap(URL.init(string:)).map { url in
            guard let key else {
              return CallMediaAPI(baseURL: url, headers: api?["headers"] as? [String: String] ?? [:])
            }
            return CallMediaAPI(baseURL: url) { [weak self] in await self?.requestHeaders(key) ?? [:] }
          },
          listenOnly: args["listenOnly"] as? Bool ?? false))
      let id = UUID().uuidString
      self.sessions[id] = session
      session.onEvent = { [weak self] event in self?.send(id, event) }
      if !session.listenOnly { self.send(id, .micPermission(.granted)) }
      self.send(id, .connection(session.connectionState))
      self.send(id, session.audioRouteEvent())
      return ["sessionId": id, "callId": session.callID, "participantId": session.participantID]
    }
  }

  @MainActor
  private func session(_ id: String) throws -> CallMediaSession {
    guard let session = sessions[id] else { throw CallMediaError.left }
    return session
  }

  @objc func setMuted(
    _ sessionId: String, muted: Bool, resolve: @escaping RCTPromiseResolveBlock,
    reject: @escaping RCTPromiseRejectBlock
  ) {
    run(resolve, reject) { [weak self] in
      try self?.session(sessionId).setMuted(muted)
      return nil
    }
  }

  @objc func setInputDevice(
    _ sessionId: String, id deviceId: String, resolve: @escaping RCTPromiseResolveBlock,
    reject: @escaping RCTPromiseRejectBlock
  ) {
    run(resolve, reject) { [weak self] in
      try self?.session(sessionId).setInputDevice(deviceId)
      return nil
    }
  }

  @objc func inputDevices(
    _ sessionId: String, resolve: @escaping RCTPromiseResolveBlock, reject: @escaping RCTPromiseRejectBlock
  ) {
    run(resolve, reject) { [weak self] in
      try self?.session(sessionId).inputDevices().map { ["id": $0.id, "label": $0.label] } ?? []
    }
  }

  @objc func syncTracks(
    _ sessionId: String, resolve: @escaping RCTPromiseResolveBlock, reject: @escaping RCTPromiseRejectBlock
  ) {
    run(resolve, reject) { [weak self] in
      await (try self?.session(sessionId))?.syncTracks()
      return nil
    }
  }

  @objc func audioRoutes(
    _ sessionId: String, resolve: @escaping RCTPromiseResolveBlock, reject: @escaping RCTPromiseRejectBlock
  ) {
    run(resolve, reject) { [weak self] in
      try self?.session(sessionId).audioRoutes().map(\.rawValue) ?? []
    }
  }

  @objc func setAudioRoute(
    _ sessionId: String, route: String, resolve: @escaping RCTPromiseResolveBlock,
    reject: @escaping RCTPromiseRejectBlock
  ) {
    run(resolve, reject) { [weak self] in
      guard let value = CallAudioRoute(rawValue: route) else { throw CallMediaError.unknownInputDevice }
      try self?.session(sessionId).setAudioRoute(value)
      return nil
    }
  }

  @objc func startScreenShare(
    _ sessionId: String, resolve: @escaping RCTPromiseResolveBlock, reject: @escaping RCTPromiseRejectBlock
  ) {
    run(resolve, reject) { [weak self] in
      try await self?.session(sessionId).startScreenShare()
      return nil
    }
  }

  @objc func stopScreenShare(
    _ sessionId: String, resolve: @escaping RCTPromiseResolveBlock, reject: @escaping RCTPromiseRejectBlock
  ) {
    run(resolve, reject) { [weak self] in
      await (try self?.session(sessionId))?.stopScreenShare()
      return nil
    }
  }

  @objc func leave(
    _ sessionId: String, resolve: @escaping RCTPromiseResolveBlock, reject: @escaping RCTPromiseRejectBlock
  ) {
    run(resolve, reject) { [weak self] in
      let session = self?.sessions.removeValue(forKey: sessionId)
      await session?.leave()
      return nil
    }
  }

  @MainActor
  private func send(_ id: String, _ event: CallMediaEvent) {
    var body: [String: Any] = ["kind": "media", "sessionId": id]
    switch event {
    case .connection(let state):
      body["type"] = "connection"
      body["value"] = state.rawValue
    case .micPermission(let permission):
      body["type"] = "micPermission"
      body["value"] = permission.rawValue
    case .levels(let levels):
      body["type"] = "levels"
      body["value"] = levels
    case .inputLevel(let level):
      body["type"] = "inputLevel"
      body["value"] = level
    case .shareEnded:
      body["type"] = "shareEnded"
    case .audioRoute(let current, let available):
      body["type"] = "audioRoute"
      body["value"] = ["current": current.rawValue, "available": available.map(\.rawValue)]
    case .reconnecting(let deadline, let reason, let network):
      body["type"] = "reconnecting"
      body["value"] = [
        "deadline_at": ISO8601DateFormatter().string(from: deadline), "reason": reason.rawValue, "network": network,
      ]
    }
    emit(body)
  }
}
