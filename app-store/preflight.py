"""Check Prime's store draft and report the privacy declarations in its iOS archive."""

import argparse
import json
import plistlib
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parent.parent
MANIFEST = ROOT / "ios/Prime/Resources/PrivacyInfo.xcprivacy"
PREFIX = "NSPrivacyCollectedDataType"


def require(condition, message):
    if not condition:
        raise SystemExit(message)


def check_metadata():
    draft = json.loads((ROOT / "app-store/metadata.tr.json").read_text())
    for field, limit in {
        "name": 30, "subtitle": 30, "promotionalText": 170,
        "description": 4000, "whatsNew": 4000, "reviewNotes": 4000,
    }.items():
        require(0 < len(draft[field].strip()) <= limit, f"Invalid length: {field}")
    require(0 < len(draft["keywords"].encode("utf-8")) <= 100, "Invalid keywords byte length")
    for field in ("supportUrl", "privacyPolicyUrl", "marketingUrl"):
        url = urlsplit(draft[field])
        require(url.scheme == "https" and url.hostname and not url.username, f"Invalid URL: {field}")
    print("PASS: Prime store draft fields, length limits and URLs")


def privacy_summary(manifest_path):
    data = plistlib.loads(manifest_path.read_bytes())
    require(data["NSPrivacyTracking"] is False, f"Unexpected tracking declaration in {manifest_path}")
    require(data["NSPrivacyTrackingDomains"] == [], f"Unexpected tracking domains in {manifest_path}")
    records = {}
    for entry in data["NSPrivacyCollectedDataTypes"]:
        name = entry[PREFIX].removeprefix(PREFIX)
        linked = entry[PREFIX + "Linked"]
        purposes = entry[PREFIX + "Purposes"]
        require(name and name not in records, f"Missing or duplicate data type in {manifest_path}")
        require(type(linked) is bool and entry[PREFIX + "Tracking"] is False, f"Invalid privacy flags for {name}")
        require(purposes and all(p.startswith(PREFIX + "Purpose") for p in purposes), f"Missing or invalid purposes for {name}")
        records[name] = {"linked": linked, "purposes": sorted(p.removeprefix(PREFIX + "Purpose") for p in purposes)}
    for entry in data["NSPrivacyAccessedAPITypes"]:
        require(entry.get("NSPrivacyAccessedAPIType") and entry.get("NSPrivacyAccessedAPITypeReasons"),
                f"Missing required-reason API declaration in {manifest_path}")
    return {"collectedData": records, "requiredReasonAPIs": data["NSPrivacyAccessedAPITypes"]}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--app", type=Path, help="Path to the archived Prime.app")
    parser.add_argument("--report", type=Path)
    args = parser.parse_args()
    check_metadata()
    source = privacy_summary(MANIFEST)
    for data_type in ("ProductInteraction", "DeviceID"):
        require(source["collectedData"].get(data_type, {}).get("linked") is True,
                f"{data_type} must be declared as linked while events keep a stable installation ID")
    # Reconcile this snapshot with App Store Connect when data use changes.
    expected = {
        "ProductInteraction": ["Analytics", "AppFunctionality"],
        "DeviceID": ["Analytics", "AppFunctionality", "DeveloperAdvertising", "ProductPersonalization"],
        "UserID": ["AppFunctionality"],
        "OtherDataTypes": ["AppFunctionality", "DeveloperAdvertising", "ProductPersonalization"],
        "CustomerSupport": ["AppFunctionality"],
        "EmailAddress": ["AppFunctionality"],
    }
    require(set(source["collectedData"]) == set(expected), "Recheck App Privacy data types")
    for name, purposes in expected.items():
        record = source["collectedData"][name]
        require(record["linked"] is True and record["purposes"] == sorted(purposes),
                f"Recheck App Privacy linkage and purposes for {name}")
    if args.app:
        bundled = args.app / "PrivacyInfo.xcprivacy"
        manifests = sorted(args.app.rglob("PrivacyInfo.xcprivacy"))
        require(bundled in manifests, "Privacy manifest is missing from the archive")
        require(privacy_summary(bundled) == source, "Packaged privacy declarations differ from source")
        report = {str(path.relative_to(args.app)): privacy_summary(path) for path in manifests}
        print(f"PASS: {len(report)} packaged privacy manifest(s); root declaration matches source")
        if args.report:
            args.report.parent.mkdir(parents=True, exist_ok=True)
            args.report.write_text(json.dumps(report, indent=2, sort_keys=True) + "\n")


if __name__ == "__main__":
    main()
