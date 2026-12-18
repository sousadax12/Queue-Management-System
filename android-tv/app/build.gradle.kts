import org.jetbrains.kotlin.gradle.dsl.JvmTarget

// DisplayActivity, Hilt wiring and (later) boot receiver, kiosk, pairing and diagnostics UI.
plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.compose)
    alias(libs.plugins.ksp)
    alias(libs.plugins.hilt)
    alias(libs.plugins.google.services)
    // Adds the build id Crashlytics needs to accept a report. Nothing is uploaded at build time: no R8, no mapping file.
    alias(libs.plugins.firebase.crashlytics)
}

// Debug builds talk to the Firebase emulators when this is set, e.g.
// `./gradlew installDebug -PfirebaseEmulatorHost=10.0.2.2` (see README, "Firestore emulator").
val firebaseEmulatorHost = providers.gradleProperty("firebaseEmulatorHost").orElse("").get()

// Crash reports (Firebase Crashlytics) are sent by release builds only. A debug build sends them when built with
// `-PcrashlyticsCollection=true`, to check the setup end to end (see README, "Crash reporting").
val crashlyticsDebugCollection = providers.gradleProperty("crashlyticsCollection").orElse("false").get().toBoolean()

android {
    namespace = "pro.joaosousa.queuedisplay.tv"
    compileSdk = libs.versions.compileSdk.get().toInt()

    defaultConfig {
        applicationId = "pro.joaosousa.queuedisplay.tv"
        minSdk = libs.versions.minSdk.get().toInt()
        targetSdk = libs.versions.targetSdk.get().toInt()
        versionCode = 1
        versionName = "0.1.0"
    }

    buildTypes {
        debug {
            buildConfigField("String", "FIREBASE_EMULATOR_HOST", "\"$firebaseEmulatorHost\"")
            manifestPlaceholders["crashlyticsCollectionEnabled"] = crashlyticsDebugCollection
        }
        release {
            // Release builds always use the real project.
            buildConfigField("String", "FIREBASE_EMULATOR_HOST", "\"\"")
            manifestPlaceholders["crashlyticsCollectionEnabled"] = true
            isMinifyEnabled = false
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
        }
    }

    buildFeatures {
        compose = true
        buildConfig = true
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    testOptions {
        unitTests.isIncludeAndroidResources = true
    }

    lint {
        // targetSdk 35 is deliberate: Play requires 34+ for TV apps (design doc, D1).
        disable += "OldTargetApi"
    }
}

kotlin {
    compilerOptions {
        jvmTarget.set(JvmTarget.JVM_17)
    }
}

dependencies {
    implementation(project(":domain"))
    implementation(project(":data"))
    implementation(project(":ui"))

    implementation(libs.androidx.core.ktx)
    implementation(libs.androidx.activity.compose)
    implementation(platform(libs.compose.bom))

    implementation(libs.androidx.lifecycle.runtime.compose)
    implementation(libs.androidx.lifecycle.viewmodel.ktx)

    implementation(libs.hilt.android)
    ksp(libs.hilt.compiler)

    testImplementation(libs.junit4)
    testImplementation(libs.robolectric)
    testImplementation(libs.androidx.test.core)
    testImplementation(libs.hilt.android.testing)
    kspTest(libs.hilt.compiler)
}
