pluginManagement {
    repositories {
        google {
            content {
                includeGroupByRegex("com\\.android.*")
                includeGroupByRegex("com\\.google.*")
                includeGroupByRegex("androidx.*")
            }
        }
        mavenCentral()
        gradlePluginPortal()
    }
}

dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        mavenCentral()
    }
}

rootProject.name = "queue-display-tv"

include(":app", ":domain", ":data", ":ui")

// The native operator app (design docs/design/2026-11-21-native-operator-app.md, Option B).
include(":operator")
// The self-updater both apps share.
include(":update")
