#!/usr/bin/env python3
"""Validate an exported App Store IPA. Usage: verify-ipa.py app.ipa bundle.id TEAMID"""
import glob
import os
import plistlib
import subprocess
import sys
import tempfile

if len(sys.argv) != 4:
    raise SystemExit("Usage: verify-ipa.py app.ipa bundle.id TEAMID")
ipa, bundle_id, team = sys.argv[1:4]

def run(*cmd, stdout=subprocess.PIPE):
    return subprocess.run(cmd, check=True, stdout=stdout, stderr=subprocess.PIPE)

def check(ok, label):
    print(("PASS: " if ok else "FAIL: ") + label, flush=True)
    if not ok:
        raise SystemExit(1)

with tempfile.TemporaryDirectory(prefix="fitness-pro-ipa-") as tmp:
    run("ditto", "-x", "-k", ipa, tmp, stdout=subprocess.DEVNULL)
    apps = glob.glob(os.path.join(tmp, "Payload", "*.app"))
    check(len(apps) == 1, "exactly one application in IPA")
    app = apps[0]

    run("codesign", "--verify", "--deep", "--strict", app, stdout=subprocess.DEVNULL)
    check(True, "Apple code signature verifies")
    details = run("codesign", "-dvv", app).stderr.decode(errors="replace")
    check("Authority=Apple Distribution" in details, "signed with Apple Distribution")

    with open(os.path.join(app, "Info.plist"), "rb") as f:
        info = plistlib.load(f)
    check(info.get("CFBundleIdentifier") == bundle_id, "bundle identifier matches")
    check(bool(info.get("NSHealthShareUsageDescription")), "HealthKit read purpose text is present")
    check(not info.get("NSHealthUpdateUsageDescription"), "no HealthKit write purpose text")

    entitlements_path = os.path.join(tmp, "signed-entitlements.plist")
    run("codesign", "-d", "--entitlements", ":-", app, stdout=open(entitlements_path, "wb"))
    with open(entitlements_path, "rb") as f:
        signed = plistlib.load(f)

    profile_path = os.path.join(app, "embedded.mobileprovision")
    check(os.path.isfile(profile_path), "embedded provisioning profile exists")
    profile_path_out = os.path.join(tmp, "profile.plist")
    run("security", "cms", "-D", "-i", profile_path, stdout=open(profile_path_out, "wb"))
    with open(profile_path_out, "rb") as f:
        profile = plistlib.load(f)
    allowed = profile.get("Entitlements", {})

    check("ProvisionedDevices" not in profile and not profile.get("ProvisionsAllDevices"),
          "profile is an App Store distribution profile")
    check(allowed.get("get-task-allow") is False and not signed.get("get-task-allow"),
          "debug entitlement is disabled")
    expected_app_id = f"{team}.{bundle_id}"
    check(signed.get("application-identifier") == expected_app_id, "signed application identifier matches")
    check(allowed.get("application-identifier") == expected_app_id, "profile application identifier matches")
    check(signed.get("com.apple.developer.team-identifier") == team, "signed team identifier matches")
    check(signed.get("com.apple.developer.healthkit") is True, "signature contains HealthKit entitlement")
    check(allowed.get("com.apple.developer.healthkit") is True, "profile authorizes HealthKit")
    for key in ("com.apple.developer.healthkit.access", "com.apple.developer.healthkit.background-delivery"):
        check(key not in signed, f"no extra HealthKit entitlement: {key}")
print("PASS: IPA validation completed.")
