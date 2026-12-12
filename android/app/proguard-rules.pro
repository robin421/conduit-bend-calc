# Project-specific R8 / ProGuard rules for Conduit Bend Calc (com.robin421.conduitbendcalc)
# Designed for high DEX obfuscation coverage (>25%) while protecting JNI / reflection entry points.

-keepattributes SourceFile,LineNumberTable,*Annotation*,Signature,InnerClasses,EnclosingMethod

# React Native New Architecture / TurboModule / Fabric / Hermes
-keep class com.facebook.react.turbomodule.** { *; }
-keep class com.facebook.hermes.unicode.** { *; }
-keep class com.facebook.jni.** { *; }
-keepclassmembers class * extends com.facebook.react.bridge.BaseJavaModule {
    @com.facebook.react.bridge.ReactMethod <methods>;
}
-keepclassmembers class * implements com.facebook.react.bridge.NativeModule {
    @com.facebook.react.bridge.ReactMethod <methods>;
}

# Expo Modules / Autolinking
-keepclassmembers public class expo.modules.ExpoModulesPackageList {
    public *;
}
-keep class * extends expo.modules.kotlin.modules.Module {
    public <init>();
    public expo.modules.kotlin.modules.ModuleDefinitionData definition();
}
-keep @expo.modules.core.interfaces.DoNotStrip class *
-keepclassmembers class * {
    @expo.modules.core.interfaces.DoNotStrip *;
}

# react-native-iap & Google Play Billing
-keep class com.dooboolab.rniap.** { *; }
-keep class com.android.vending.billing.** { *; }
-keep class com.android.billingclient.api.BillingClient$* { *; }
-keep class com.android.billingclient.api.Purchase* { *; }
-keep class com.android.billingclient.api.ProductDetails* { *; }
-keep class com.android.billingclient.api.BillingResult* { *; }
-keep class com.android.billingclient.api.SkuDetails* { *; }
-dontwarn com.android.billingclient.**

# RevenueCat (future-proofed reflection keep; harmless if unused)
-keep class com.revenuecat.purchases.** { *; }
-dontwarn com.revenuecat.**

# Google Play Core / In-App Review (expo-store-review)
-keep class com.google.android.play.core.review.** { *; }
-keep class com.google.android.play.core.common.** { *; }
-keep class com.google.android.play.core.tasks.** { *; }
-dontwarn com.google.android.play.core.**

# react-native-webview JavaScript bridge
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}

# Kotlin Coroutines (ServiceLoader & atomic field updaters)
-keepnames class kotlinx.coroutines.internal.MainDispatcherFactory {}
-keepnames class kotlinx.coroutines.CoroutineExceptionHandler {}
-keepclassmembers class kotlinx.coroutines.** {
    volatile <fields>;
}
-dontwarn kotlinx.coroutines.**

# Firebase / Crashlytics
-keepattributes *Annotation*
-keep public class * extends com.google.firebase.FirebaseApp
-keepclassmembers class com.google.firebase.analytics.FirebaseAnalytics {
    public *;
}

# ConduitBender Home Widget, Shortcuts & Jobsite Reminder Native Module/Receivers
-keep class com.robin421.conduitbendcalc.ConduitWidgetProvider { *; }
-keep class com.robin421.conduitbendcalc.JobReminderModule { *; }
-keep class com.robin421.conduitbendcalc.JobReminderModule$* { *; }
-keep class com.robin421.conduitbendcalc.JobReminderScheduler { *; }
-keep class com.robin421.conduitbendcalc.JobReminderReceiver { *; }
-keep class com.robin421.conduitbendcalc.JobReminderBootReceiver { *; }
-keep class com.robin421.conduitbendcalc.ConduitNativePackage { *; }
