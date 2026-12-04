// The Android Gradle plugin compiles the Kotlin sources itself (built-in Kotlin since AGP 9), so this is the only
// plugin. AGP 9.5 needs Gradle 9.6 or newer (gradle/wrapper/gradle-wrapper.properties) and JDK 17 or newer.
plugins {
    id("com.android.application") version "9.5.3" apply false
}
