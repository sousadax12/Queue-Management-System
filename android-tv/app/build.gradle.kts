import java.util.Base64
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

// The self-updater's release feed (docs/operator/DEPLOY.md, "Remote updates"). Release builds always ask GitHub.
// Debug builds have no updater unless a test feed is given, e.g.
// `-PtvUpdateFeedUrl=http://10.0.2.2:8765/releases.json` (README, "Try the self-updater on an emulator").
val releasesFeedUrl = providers.gradleProperty("releasesFeedUrl").get()
// The customer portal's address, in the pairing QR code (gradle.properties).
val portalUrl = providers.gradleProperty("portalUrl").get()
val debugUpdateFeedUrl = providers.gradleProperty("tvUpdateFeedUrl").orElse("").get()

// Release signing and versioning, the same way as :operator (see its build file and docs/operator/DEPLOY.md). The TV
// app is signed with the same release key, so it reads the same OPERATOR_* environment variables (or the matching
// Gradle properties): the release workflow sets them from its secrets. Without them `assembleRelease` builds an
// unsigned APK; it never falls back to the debug key, which would lock a box to a key we don't control.
fun releaseInput(env: String, property: String): String? =
    providers.environmentVariable(env).orElse(providers.gradleProperty(property)).orNull?.takeIf { it.isNotBlank() }

val signingInputs = mapOf(
    "OPERATOR_KEYSTORE_BASE64" to releaseInput("OPERATOR_KEYSTORE_BASE64", "operatorKeystoreBase64"),
    "OPERATOR_KEYSTORE_PASSWORD" to releaseInput("OPERATOR_KEYSTORE_PASSWORD", "operatorKeystorePassword"),
    "OPERATOR_KEY_ALIAS" to releaseInput("OPERATOR_KEY_ALIAS", "operatorKeyAlias"),
    "OPERATOR_KEY_PASSWORD" to releaseInput("OPERATOR_KEY_PASSWORD", "operatorKeyPassword"),
)
val missingSigningInputs = signingInputs.filterValues { it == null }.keys
if (missingSigningInputs.isNotEmpty() && missingSigningInputs.size < signingInputs.size) {
    // Half a configuration is a mistake, not a request for an unsigned build.
    throw GradleException("TV app release signing is partly configured; missing: ${missingSigningInputs.joinToString()}")
}

// The keystore is decoded into the build directory. Reading it back through providers.fileContents makes it a
// configuration input, so a `clean` invalidates the configuration cache and the next build decodes it again.
val releaseKeystore: File? = signingInputs["OPERATOR_KEYSTORE_BASE64"]?.let { encoded ->
    val file = layout.buildDirectory.file("signing/release.jks").get().asFile
    val bytes = Base64.getMimeDecoder().decode(encoded)
    if (!file.exists() || !file.readBytes().contentEquals(bytes)) {
        file.parentFile.mkdirs()
        file.writeBytes(bytes)
    }
    providers.fileContents(layout.buildDirectory.file("signing/release.jks")).asBytes.get()
    file
}

// The release workflow passes the release's version and `1000 + github.run_number`, the same values as :operator.
// The portal compares `versionCode` with a template's `minVersionCode` (contract/templates.json).
val tvVersionCode = providers.gradleProperty("tvVersionCode").orElse("1").get().toInt()
val tvVersionName = providers.gradleProperty("tvVersionName").orElse("0.1.0").get()

android {
    namespace = "pro.joaosousa.queuedisplay.tv"
    compileSdk = libs.versions.compileSdk.get().toInt()

    defaultConfig {
        applicationId = "pro.joaosousa.queuedisplay.tv"
        minSdk = libs.versions.minSdk.get().toInt()
        targetSdk = libs.versions.targetSdk.get().toInt()
        versionCode = tvVersionCode
        versionName = tvVersionName
    }

    signingConfigs {
        if (releaseKeystore != null) {
            create("release") {
                storeFile = releaseKeystore
                storePassword = signingInputs.getValue("OPERATOR_KEYSTORE_PASSWORD")
                keyAlias = signingInputs.getValue("OPERATOR_KEY_ALIAS")
                keyPassword = signingInputs.getValue("OPERATOR_KEY_PASSWORD")
            }
        }
    }

    buildTypes {
        debug {
            buildConfigField("String", "FIREBASE_EMULATOR_HOST", "\"$firebaseEmulatorHost\"")
            buildConfigField("String", "UPDATE_FEED_URL", "\"$debugUpdateFeedUrl\"")
            buildConfigField("String", "PORTAL_URL", "\"$portalUrl\"")
            manifestPlaceholders["crashlyticsCollectionEnabled"] = crashlyticsDebugCollection
        }
        release {
            // Release builds always use the real project.
            buildConfigField("String", "FIREBASE_EMULATOR_HOST", "\"\"")
            buildConfigField("String", "UPDATE_FEED_URL", "\"$releasesFeedUrl\"")
            buildConfigField("String", "PORTAL_URL", "\"$portalUrl\"")
            manifestPlaceholders["crashlyticsCollectionEnabled"] = true
            // Unsigned without the release key (never the debug key).
            signingConfig = signingConfigs.findByName("release")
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

    // :update's fakes and release fixtures (update/src/sharedTest), for the update test.
    sourceSets.getByName("test").kotlin.srcDir("../update/src/sharedTest/kotlin")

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
    implementation(project(":update"))

    implementation(libs.androidx.core.ktx)
    implementation(libs.androidx.activity.compose)
    implementation(platform(libs.compose.bom))

    implementation(libs.androidx.lifecycle.runtime.compose)
    implementation(libs.androidx.lifecycle.viewmodel.ktx)

    implementation(libs.hilt.android)
    ksp(libs.hilt.compiler)

    testImplementation(libs.junit4)
    testImplementation(libs.kotlinx.coroutines.test)
    testImplementation(libs.robolectric)
    testImplementation(libs.androidx.test.core)
    testImplementation(libs.hilt.android.testing)
    testImplementation(platform(libs.compose.bom))
    testImplementation(libs.compose.ui.test.junit4)
    debugImplementation(libs.compose.ui.test.manifest)
    kspTest(libs.hilt.compiler)
}
