# Security policy

## Supported versions

Only the latest `operator-v` release is supported. It is the release on the repository's
[Releases page](https://github.com/sousadax12/Queue-Management-System/releases) marked as the
latest. Fixes land on `main` and ship in the next release. Older releases do not get fixes.

## Reporting a vulnerability

Do not open a public issue for a security problem. Report it privately:

1. Open the repository's **Security** tab.
2. Choose **Report a vulnerability** and describe the problem, how to reproduce it and its impact.

This uses GitHub's private vulnerability reporting. Only the maintainers and the people you invite
can see the report. The maintainers reply there, work on a fix in a private advisory and publish it
when the fix ships.

## Firebase client configuration is public

The Firebase client configuration files in this repository (the `google-services.json` files, the
`GoogleService-Info.plist` file, `lib/firebase_options.dart` and `ios/firebase_app_id_file.json`)
hold client API keys and app IDs. Firebase designs these keys to be public: they identify the
project and do not grant access. A report that a key is visible in the repository is not a
vulnerability by itself.

Access is controlled by the Firestore security rules in [`firestore.rules`](firestore.rules),
Firebase Authentication, and Google Cloud IAM and App Check on the project. A report about a rule
that lets someone read or write data they should not is a vulnerability, and you should report it.
