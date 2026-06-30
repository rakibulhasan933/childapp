package com.childapp.webrtc

import android.app.Activity
import android.media.projection.MediaProjection
import android.util.DisplayMetrics
import com.oney.WebRTCModule.AbstractVideoCaptureController
import org.webrtc.VideoCapturer

internal class LiveScreenCaptureController(
    private val activity: Activity,
    private val mediaProjection: MediaProjection,
    private val metrics: DisplayMetrics,
    private val onCaptureEnded: (() -> Unit)? = null,
) : AbstractVideoCaptureController(metrics.widthPixels, metrics.heightPixels, DEFAULT_FPS) {

  override fun getDeviceId(): String = "custom-screen-capture"

  override fun dispose() {
    try {
      super.dispose()
    } finally {
      ScreenCaptureForegroundService.stop(activity)
    }
  }

  override fun createVideoCapturer(): VideoCapturer {
    return ProjectionScreenCapturer(mediaProjection) {
      capturerEventsListener?.onCapturerEnded()
      onCaptureEnded?.invoke()
    }
  }

  private companion object {
    private const val DEFAULT_FPS = 30
  }
}
