Pod::Spec.new do |s|
  s.name = 'StackshiftSupportCallsReactNative'
  s.version = '0.1.0'
  s.summary = 'React Native bridge for Stackshift Support in-app calls.'
  s.homepage = 'https://stackshift.cloud'
  s.license = { :type => 'MIT', :file => 'LICENSE' }
  s.author = 'Stackshift Cloud Limited'
  s.source = { :path => '.' }
  s.platform = :ios, '16.0'
  s.swift_version = '5.9'
  s.source_files = 'ios/**/*.{swift,m}'
  s.dependency 'React-Core'
  s.dependency 'StackshiftSupportCalls', '~> 0.1.0'
end
