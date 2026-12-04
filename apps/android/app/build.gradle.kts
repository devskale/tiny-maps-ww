// The app: one Activity with a WebView that serves the app bundle from the app's own address (docs/apps.md)
plugins {
    id("com.android.application")
}

android {
    namespace = "at.nenaj.tinymaps"
    compileSdk = 37

    defaultConfig {
        applicationId = "at.nenaj.tinymaps"
        minSdk = 26
        targetSdk = 37
        // CI passes its run number and the release's tag (.github/workflows/android.yml); a build by hand is 1.0 (1)
        versionCode = providers.gradleProperty("tinymaps.versionCode").orNull?.toInt() ?: 1
        versionName = providers.gradleProperty("tinymaps.versionName").orNull ?: "1.0"
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    // The bundle goes into the APK's assets as www/. scripts/app_bundle.py builds it outside Gradle, and it is never
    // in git (about 110 MB)
    sourceSets.named("main") {
        assets.directories += file("bundle").path
    }
}

dependencies {
    implementation("androidx.activity:activity:1.13.0")
    implementation("androidx.webkit:webkit:1.18.0")
}

// Without the bundle the app would open to an empty page: the build stops and says how to make it
tasks.matching { it.name == "preBuild" }.configureEach {
    val appJson = file("bundle/www/phone/app.json")
    doFirst {
        if (!appJson.isFile) {
            throw GradleException("No app bundle in ${appJson.parentFile.parentFile}: run " +
                "python3 -I scripts/app_bundle.py apps/android/app/bundle/www in the repository first (docs/apps.md)")
        }
    }
}
