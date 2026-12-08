package com.stackshift.support.calls.reactnative

import com.facebook.react.ReactPackage
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableMap
import com.facebook.react.bridge.WritableMap
import com.facebook.react.modules.core.DeviceEventManagerModule
import com.facebook.react.uimanager.ViewManager
import com.stackshift.support.calls.CallAudioRoute
import com.stackshift.support.calls.CallMedia
import com.stackshift.support.calls.CallsTime
import com.stackshift.support.calls.CallMediaApi
import com.stackshift.support.calls.CallMediaEvent
import com.stackshift.support.calls.CallMediaException
import com.stackshift.support.calls.CallMediaJoin
import com.stackshift.support.calls.CallMediaOptions
import com.stackshift.support.calls.CallMediaSession
import com.stackshift.support.calls.CallMicPermission
import com.stackshift.support.calls.SupportCalls
import com.stackshift.support.calls.SupportCallsTokenAuth
import java.net.URI
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull
import org.json.JSONArray
import org.json.JSONObject

class StackshiftSupportCallsModule(private val context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main)
    private val sessions = ConcurrentHashMap<String, CallMediaSession>()
    private val tokenRequests = ConcurrentHashMap<String, CompletableDeferred<String?>>()
    private val headerRequests = ConcurrentHashMap<String, CompletableDeferred<Map<String, String>>>()

    override fun getName() = "StackshiftSupportCalls"

    override fun invalidate() {
        scope.cancel()
        super.invalidate()
    }

    @ReactMethod fun addListener(eventName: String) = Unit

    @ReactMethod fun removeListeners(count: Double) = Unit

    private fun emit(body: WritableMap) {
        if (!context.hasActiveReactInstance()) return
        context.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java).emit(EVENT_NAME, body)
    }

    private fun run(promise: Promise, work: suspend () -> Any?) {
        scope.launch {
            try {
                promise.resolve(work())
            } catch (error: CallMediaException) {
                promise.reject(error.code, error.code, error)
            } catch (error: Exception) {
                promise.reject("request_failed", error.message, error)
            }
        }
    }

    private suspend fun requestToken(force: Boolean): String {
        val id = UUID.randomUUID().toString()
        val result = CompletableDeferred<String?>()
        tokenRequests[id] = result
        emit(Arguments.createMap().apply {
            putString("kind", "accessToken")
            putString("requestId", id)
            putBoolean("forceRefresh", force)
        })
        return result.await() ?: throw CallMediaException("session_required", 401)
    }

    private suspend fun requestHeaders(key: String): Map<String, String> {
        val id = UUID.randomUUID().toString()
        val result = CompletableDeferred<Map<String, String>>()
        headerRequests[id] = result
        emit(Arguments.createMap().apply {
            putString("kind", "mediaHeaders")
            putString("requestId", id)
            putString("key", key)
        })
        return try {
            withTimeoutOrNull(5_000) { result.await() }.orEmpty()
        } finally {
            headerRequests.remove(id)
        }
    }

    @ReactMethod fun provideMediaHeaders(requestId: String, headers: ReadableMap?) {
        headerRequests.remove(requestId)?.complete(headers?.toHashMap()?.mapValues { it.value?.toString().orEmpty() }.orEmpty())
    }

    @ReactMethod fun provideAccessToken(requestId: String, token: String?) {
        tokenRequests.remove(requestId)?.complete(token?.ifEmpty { null })
    }

    @ReactMethod fun configure(options: ReadableMap, promise: Promise) = run(promise) {
        val origin = URI(options.getString("apiOrigin") ?: throw CallMediaException("not_configured"))
        val prefix = if (options.hasKey("pathPrefix") && !options.isNull("pathPrefix")) options.getString("pathPrefix")!! else "/support/native/v1"
        SupportCalls.configure(
            context, SupportCallsTokenAuth(origin, prefix) { force -> requestToken(force) },
            SupportCalls.Options(appId = optional(options, "appId"), displayName = optional(options, "displayName")),
        )
        SupportCalls.onOpenCall = { id -> emit(Arguments.createMap().apply { putString("kind", "openCall"); putString("callId", id) }) }
        SupportCalls.onCallEndedBySystem = { id -> emit(Arguments.createMap().apply { putString("kind", "callEndedBySystem"); putString("callId", id) }) }
        null
    }

    @ReactMethod fun setAlertDeviceToken(token: String, promise: Promise) = run(promise) {
        SupportCalls.registerDevice(token)
        null
    }

    @ReactMethod fun capabilities(promise: Promise) = run(promise) {
        val caps = SupportCalls.capabilities(context)
        Arguments.createMap().apply {
            putBoolean("system_call_ui", caps.systemCallUi)
            putBoolean("voip_push", caps.voipPush)
            putBoolean("full_screen", caps.fullScreen)
        }
    }

    @ReactMethod fun handlePush(data: ReadableMap, promise: Promise) = run(promise) {
        SupportCalls.handlePushData(context, data.toHashMap().mapValues { it.value?.toString().orEmpty() })
    }

    @ReactMethod fun join(callId: String, deviceLabel: String?, promise: Promise) = run(promise) {
        val join = SupportCalls.join(callId, deviceLabel)
        Arguments.createMap().apply {
            putMap("call", Arguments.makeNativeMap(toMap(join.call)))
            putMap("media", Arguments.makeNativeMap(mapOf(
                "provider" to join.media.provider, "expires_at" to join.media.expiresAt, "payload" to toMap(JSONObject(join.media.payload)),
            )))
        }
    }

    @ReactMethod fun decline(callId: String, promise: Promise) = run(promise) {
        SupportCalls.decline(callId)
        null
    }

    @ReactMethod fun reportEnded(callId: String, promise: Promise) = run(promise) {
        SupportCalls.reportEnded(callId)
        null
    }

    @ReactMethod fun start(join: ReadableMap, options: ReadableMap, promise: Promise) = run(promise) {
        val api = if (options.hasKey("api") && !options.isNull("api")) options.getMap("api") else null
        val headers = api?.takeIf { it.hasKey("headers") && !it.isNull("headers") }?.getMap("headers")?.toHashMap()
            ?.mapValues { it.value.toString() }.orEmpty()
        val mediaOptions = CallMediaOptions(
            inputDeviceId = optional(options, "inputDeviceId"), callId = optional(options, "callId"),
            api = api?.let { optional(it, "baseUrl") }?.let { url ->
                val key = optional(api, "headersKey")
                if (key == null) CallMediaApi(url, headers) else CallMediaApi(url) { requestHeaders(key) }
            },
            listenOnly = options.hasKey("listenOnly") && !options.isNull("listenOnly") && options.getBoolean("listenOnly"),
        )
        val session = CallMedia.start(CallMediaJoin.fromJson(JSONObject(join.toHashMap())), mediaOptions)
        val id = UUID.randomUUID().toString()
        sessions[id] = session
        session.onEvent = { event -> send(id, event) }
        if (!session.listenOnly) send(id, CallMediaEvent.MicPermission(CallMicPermission.GRANTED))
        send(id, CallMediaEvent.Connection(session.connection.value))
        send(id, session.audioRouteEvent())
        Arguments.createMap().apply {
            putString("sessionId", id)
            putString("callId", session.callId)
            putString("participantId", session.participantId)
        }
    }

    private fun session(id: String) = sessions[id] ?: throw CallMediaException("left")

    @ReactMethod fun setMuted(sessionId: String, muted: Boolean, promise: Promise) = run(promise) {
        session(sessionId).setMuted(muted)
        null
    }

    @ReactMethod fun setInputDevice(sessionId: String, id: String, promise: Promise) = run(promise) {
        session(sessionId).setInputDevice(id)
        null
    }

    @ReactMethod fun inputDevices(sessionId: String, promise: Promise) = run(promise) {
        Arguments.createArray().apply {
            session(sessionId).inputDevices().forEach { device ->
                pushMap(Arguments.createMap().apply { putString("id", device.id); putString("label", device.label) })
            }
        }
    }

    @ReactMethod fun syncTracks(sessionId: String, promise: Promise) = run(promise) {
        session(sessionId).syncTracks()
        null
    }

    @ReactMethod fun audioRoutes(sessionId: String, promise: Promise) = run(promise) {
        Arguments.createArray().apply { session(sessionId).audioRoutes().forEach { pushString(it.wire) } }
    }

    @ReactMethod fun setAudioRoute(sessionId: String, route: String, promise: Promise) = run(promise) {
        session(sessionId).setAudioRoute(CallAudioRoute.entries.firstOrNull { it.wire == route } ?: throw CallMediaException("unknown_audio_route"))
        null
    }

    @ReactMethod fun startScreenShare(sessionId: String, promise: Promise) = run(promise) {
        session(sessionId).startScreenShare()
        null
    }

    @ReactMethod fun stopScreenShare(sessionId: String, promise: Promise) = run(promise) {
        session(sessionId).stopScreenShare()
        null
    }

    @ReactMethod fun leave(sessionId: String, promise: Promise) = run(promise) {
        sessions.remove(sessionId)?.leave()
        null
    }

    private fun send(id: String, event: CallMediaEvent) {
        val body = Arguments.createMap().apply {
            putString("kind", "media")
            putString("sessionId", id)
        }
        when (event) {
            is CallMediaEvent.Connection -> body.putString("type", "connection").also { body.putString("value", event.state.wire) }
            is CallMediaEvent.MicPermission -> body.putString("type", "micPermission").also { body.putString("value", event.permission.wire) }
            is CallMediaEvent.Levels -> body.putString("type", "levels").also {
                body.putMap("value", Arguments.createMap().apply { event.levels.forEach { (key, level) -> putDouble(key, level) } })
            }
            is CallMediaEvent.InputLevel -> body.putString("type", "inputLevel").also { body.putDouble("value", event.level) }
            CallMediaEvent.ShareEnded -> body.putString("type", "shareEnded")
            is CallMediaEvent.AudioRoute -> body.putString("type", "audioRoute").also {
                body.putMap("value", Arguments.createMap().apply {
                    putString("current", event.current.wire)
                    putArray("available", Arguments.createArray().apply { event.available.forEach { pushString(it.wire) } })
                })
            }
            is CallMediaEvent.Reconnecting -> body.putString("type", "reconnecting").also {
                body.putMap("value", Arguments.createMap().apply {
                    putString("deadline_at", CallsTime.iso(event.deadlineAt))
                    putString("reason", event.reason.wire)
                    putString("network", event.network)
                })
            }
        }
        emit(body)
    }

    private fun optional(map: ReadableMap, key: String) = if (map.hasKey(key) && !map.isNull(key)) map.getString(key) else null

    private fun toMap(json: JSONObject): Map<String, Any?> = json.keys().asSequence().associateWith { value(json.opt(it)) }

    private fun value(item: Any?): Any? = when (item) {
        is JSONObject -> toMap(item)
        is JSONArray -> (0 until item.length()).map { value(item.opt(it)) }
        JSONObject.NULL -> null
        else -> item
    }

    companion object { const val EVENT_NAME = "StackshiftSupportCallsEvent" }
}

class StackshiftSupportCallsPackage : ReactPackage {
    override fun createNativeModules(context: ReactApplicationContext): List<NativeModule> = listOf(StackshiftSupportCallsModule(context))
    override fun createViewManagers(context: ReactApplicationContext): List<ViewManager<*, *>> = emptyList()
}
