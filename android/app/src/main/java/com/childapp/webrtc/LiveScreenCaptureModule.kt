package com.childapp.webrtc

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.media.projection.MediaProjection
import android.media.projection.MediaProjectionManager
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.BaseActivityEventListener
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.oney.WebRTCModule.WebRTCModule

class LiveScreenCaptureModule(
    reactContext: ReactApplicationContext,
) : ReactContextBaseJavaModule(reactContext) {

  private val requestCode = 48731
  private var pendingStartPromise: Promise? = null
  private var pendingStartCancelled = false
  private var currentStreamId: String? = null
  private var currentTrackId: String? = null

  private val activityEventListener =
      object : BaseActivityEventListener() {
        override fun onActivityResult(activity: Activity, requestCode: Int, resultCode: Int, data: Intent?) {
          super.onActivityResult(activity, requestCode, resultCode, data)
          if (requestCode != this@LiveScreenCaptureModule.requestCode) {
            return
          }

          val startPromise = pendingStartPromise ?: return
          pendingStartPromise = null

          if (pendingStartCancelled) {
            startPromise.reject("E_ABORTED", "Screen capture was cancelled.")
            pendingStartCancelled = false
            return
          }

          if (resultCode != Activity.RESULT_OK || data == null) {
            startPromise.reject("NotAllowedError", "Screen capture permission denied.")
            return
          }

          startForegroundServiceThenCapture(activity, resultCode, data, startPromise)
        }
      }

  init {
    reactContext.addActivityEventListener(activityEventListener)
  }

  override fun getName(): String = "LiveScreenCaptureModule"

  @ReactMethod
  fun startCapture(promise: Promise) {
    if (pendingStartPromise != null || currentTrackId != null) {
      promise.reject("E_BUSY", "Screen capture is already active.")
      return
    }

    val activity = currentActivity()
    if (activity == null) {
      promise.reject("E_NO_ACTIVITY", "No current Activity.")
      return
    }

    pendingStartCancelled = false
    pendingStartPromise = promise

    val projectionManager =
        activity.application.getSystemService(Context.MEDIA_PROJECTION_SERVICE) as? MediaProjectionManager
    if (projectionManager == null) {
      pendingStartPromise = null
      promise.reject("E_NO_MANAGER", "MediaProjectionManager is null.")
      return
    }

    activity.startActivityForResult(
        projectionManager.createScreenCaptureIntent(),
        requestCode,
    )
  }

  @ReactMethod
  fun stopCapture(promise: Promise) {
    pendingStartCancelled = true

    val startPromise = pendingStartPromise
    if (startPromise != null) {
      pendingStartPromise = null
      startPromise.reject("E_ABORTED", "Screen capture was cancelled.")
    }

    stopActiveCapture()
    promise.resolve(true)
  }

  private fun startForegroundServiceThenCapture(
      activity: Activity,
      resultCode: Int,
      data: Intent,
      promise: Promise,
  ) {
    ScreenCaptureForegroundService.start(activity) { error ->
      if (error != null) {
        promise.reject("E_FOREGROUND_SERVICE", "Failed to start screen capture foreground service.", error)
        return@start
      }

      if (pendingStartCancelled) {
        pendingStartCancelled = false
        ScreenCaptureForegroundService.stop(reactApplicationContext)
        promise.reject("E_ABORTED", "Screen capture was cancelled.")
        return@start
      }

      startCaptureWithPermission(activity, resultCode, data, promise)
    }
  }

  private fun startCaptureWithPermission(
      activity: Activity,
      resultCode: Int,
      data: Intent,
      promise: Promise,
  ) {
    val webRTCModule = reactApplicationContext.getNativeModule(WebRTCModule::class.java)
    if (webRTCModule == null) {
      promise.reject("E_WEBRTC", "WebRTCModule is not available.")
      return
    }

    val mediaProjectionManager =
        activity.application.getSystemService(Context.MEDIA_PROJECTION_SERVICE) as? MediaProjectionManager
    if (mediaProjectionManager == null) {
      promise.reject("E_NO_MANAGER", "MediaProjectionManager is null.")
      return
    }

    val mediaProjection: MediaProjection =
        mediaProjectionManager.getMediaProjection(resultCode, data)
            ?: run {
              ScreenCaptureForegroundService.stop(reactApplicationContext)
              promise.reject("E_CAPTURE", "Failed to create MediaProjection.")
              return
            }

    val metrics = reactApplicationContext.resources.displayMetrics
    val controller =
        LiveScreenCaptureController(
            activity,
            mediaProjection,
            metrics,
        ) {
          stopActiveCapture()
        }

    val track = webRTCModule.createVideoTrack(controller)
    if (track == null) {
      mediaProjection.stop()
      ScreenCaptureForegroundService.stop(reactApplicationContext)
      promise.reject("E_CAPTURE", "Failed to create video track.")
      return
    }

    webRTCModule.createStream(arrayOf(track)) { streamId, tracksInfo ->
      if (tracksInfo.isEmpty()) {
        webRTCModule.mediaStreamTrackRelease(track.id())
        mediaProjection.stop()
        ScreenCaptureForegroundService.stop(reactApplicationContext)
        promise.reject("E_CAPTURE", "Failed to create track metadata.")
        return@createStream
      }

      synchronized(this) {
        currentStreamId = streamId
        currentTrackId = track.id()
      }

      val result = Arguments.createMap()
      result.putString("streamId", streamId)
      result.putMap("track", tracksInfo[0])
      promise.resolve(result)
    }
  }

  private fun stopActiveCapture() {
    val trackId: String?
    synchronized(this) {
      trackId = currentTrackId
      currentStreamId = null
      currentTrackId = null
    }

    val webRTCModule = reactApplicationContext.getNativeModule(WebRTCModule::class.java)
    if (trackId != null) {
      webRTCModule?.mediaStreamTrackSetEnabled(-1, trackId, false)
    }

    ScreenCaptureForegroundService.stop(reactApplicationContext)
  }

  private fun currentActivity(): Activity? {
    return reactApplicationContext.currentActivity
  }
}
