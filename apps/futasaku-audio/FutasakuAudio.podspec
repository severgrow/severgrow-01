require 'json'

package = JSON.parse(File.read(File.join(__dir__, 'package.json')))

# Only for an app project that still uses CocoaPods. A Swift Package Manager project (the default
# for a new Capacitor app) reads Package.swift instead.
Pod::Spec.new do |s|
  s.name = 'FutasakuAudio'
  s.version = package['version']
  s.summary = package['description']
  s.license = package['license']
  s.homepage = 'https://www.futasaku.com'
  s.author = 'FUTASAKU'
  s.source = { :path => '.' }
  s.source_files = 'ios/Sources/**/*.{swift,h,m,c,cc,mm,cpp}'
  s.ios.deployment_target = '16.0'
  s.dependency 'Capacitor'
  s.swift_version = '5.1'
end
