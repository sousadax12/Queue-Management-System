import org.jetbrains.kotlin.gradle.dsl.JvmTarget

// The self-updater both apps share (docs/operator/DEPLOY.md, "Remote updates"): the release feed, the download and
// its SHA-256 check, and the hand-over to Android's PackageInstaller. Its manifest adds the permissions and the
// receiver that reopens an app after its update. Each app says which release file is its own (UpdateConfig).
plugins {
    alias(libs.plugins.android.library)
    alias(libs.plugins.ksp)
    alias(libs.plugins.hilt)
}

android {
    namespace = "pro.joaosousa.queuedisplay.update"
    compileSdk = libs.versions.compileSdk.get().toInt()

    defaultConfig {
        minSdk = libs.versions.minSdk.get().toInt()
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    // The fakes and release fixtures, shared with the apps' update tests.
    sourceSets.getByName("test").kotlin.srcDir("src/sharedTest/kotlin")

    testOptions {
        unitTests.isIncludeAndroidResources = true
    }
}

kotlin {
    compilerOptions {
        jvmTarget.set(JvmTarget.JVM_17)
    }
}

dependencies {
    implementation(libs.androidx.core.ktx)
    implementation(libs.kotlinx.coroutines.core)
    // GitHub's release list is read with the JSON tree API (no serialization plugin).
    implementation(libs.kotlinx.serialization.json)

    implementation(libs.hilt.android)
    ksp(libs.hilt.compiler)

    testImplementation(libs.junit4)
    testImplementation(libs.kotlinx.coroutines.test)
    testImplementation(libs.robolectric)
    testImplementation(libs.androidx.test.core)
}
