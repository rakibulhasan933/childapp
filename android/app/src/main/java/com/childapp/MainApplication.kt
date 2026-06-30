package com.childapp

import android.app.Application
import com.childapp.webrtc.LiveScreenCapturePackage
import com.childapp.webrtc.NoopNetworkChangeDetectorFactory
import com.facebook.react.PackageList
import com.facebook.react.ReactApplication
import com.facebook.react.ReactHost
import com.facebook.react.ReactNativeHost
import com.facebook.react.ReactPackage
import com.facebook.react.defaults.DefaultNewArchitectureEntryPoint
import com.facebook.react.defaults.DefaultReactHost
import com.facebook.react.defaults.DefaultReactNativeHost
import com.facebook.react.soloader.OpenSourceMergedSoMapping
import com.facebook.soloader.SoLoader
import com.oney.WebRTCModule.WebRTCModuleOptions
import org.webrtc.NetworkMonitor

class MainApplication : Application(), ReactApplication {

  override fun onCreate() {
    super.onCreate()

    SoLoader.init(this, OpenSourceMergedSoMapping)
    DefaultNewArchitectureEntryPoint.load()

    // Configure react-native-webrtc before WebRTCModule constructs PeerConnectionFactory.
    WebRTCModuleOptions.getInstance().apply {
      enableMediaProjectionService = true
      fieldTrials = "WebRTC-Network-Monitor/Disabled/"
      disableNetworkMonitor = true
    }
    NetworkMonitor.getInstance().setNetworkChangeDetectorFactory(NoopNetworkChangeDetectorFactory())
  }

  @Suppress("DEPRECATION")
  override val reactNativeHost: ReactNativeHost by lazy {
    object : DefaultReactNativeHost(this) {
      override fun getUseDeveloperSupport(): Boolean = BuildConfig.DEBUG

      override fun getPackages(): List<ReactPackage> =
          PackageList(this@MainApplication).packages.apply {
            // Packages that cannot be autolinked yet can be added manually here, for example:
            // add(MyReactNativePackage())
            add(LiveScreenCapturePackage())
          }

      override fun getJSMainModuleName(): String = "index"
    }
  }

  override val reactHost: ReactHost by lazy {
    DefaultReactHost.getDefaultReactHost(applicationContext, reactNativeHost)
  }
}
