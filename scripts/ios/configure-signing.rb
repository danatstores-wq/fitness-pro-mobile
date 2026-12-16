# Configure manual App Store signing for the app target only.
# CocoaPods targets remain unsigned to avoid static-library signing failures.
require 'xcodeproj'
require 'pathname'

project_path = Dir.glob('ios/*.xcodeproj/project.pbxproj').first or abort 'No Xcode project in ios/'
project = Xcodeproj::Project.open(File.dirname(project_path))
apps = project.targets.select { |t| t.product_type == 'com.apple.product-type.application' }
abort "Expected exactly one app target, found #{apps.map(&:name)}" unless apps.size == 1

app = apps.first
config = app.build_configurations.find { |c| c.name == 'Release' } or abort 'No app Release configuration'
settings = config.build_settings
entitlements = settings['CODE_SIGN_ENTITLEMENTS']
abort 'CODE_SIGN_ENTITLEMENTS is missing from the generated app target.' unless entitlements && !entitlements.empty?
entitlements_path = Pathname.new(entitlements)
entitlements_path = Pathname.new('ios').join(entitlements_path) unless entitlements_path.absolute?
abort "HealthKit entitlements file not found: #{entitlements_path}" unless entitlements_path.file?

settings['CODE_SIGN_STYLE'] = 'Manual'
settings['DEVELOPMENT_TEAM'] = ENV.fetch('TEAM_ID')
settings['CODE_SIGN_IDENTITY'] = 'Apple Distribution'
settings['CODE_SIGN_IDENTITY[sdk=iphoneos*]'] = 'Apple Distribution'
settings['PROVISIONING_PROFILE_SPECIFIER'] = ENV.fetch('PROFILE_NAME')
settings['PROVISIONING_PROFILE'] = ENV.fetch('PROFILE_UUID')
settings['PRODUCT_BUNDLE_IDENTIFIER'] = ENV.fetch('BUNDLE_ID')
settings['CODE_SIGN_ENTITLEMENTS'] = entitlements_path.to_s
settings['CODE_SIGNING_ALLOWED'] = 'YES'
settings['CODE_SIGNING_REQUIRED'] = 'YES'
project.save

pods_path = 'ios/Pods/Pods.xcodeproj'
abort 'CocoaPods project missing; run pod install before signing configuration.' unless File.file?(File.join(pods_path, 'project.pbxproj'))
pods = Xcodeproj::Project.open(pods_path)
pods.targets.each do |target|
  target.build_configurations.each do |configuration|
    configuration.build_settings['CODE_SIGNING_ALLOWED'] = 'NO'
    configuration.build_settings['CODE_SIGNING_REQUIRED'] = 'NO'
  end
end
pods.save

puts "PASS: #{app.name} Release uses manual Apple Distribution signing and profile #{ENV.fetch('PROFILE_NAME')}."
puts "PASS: disabled code signing on #{pods.targets.length} CocoaPods targets."
