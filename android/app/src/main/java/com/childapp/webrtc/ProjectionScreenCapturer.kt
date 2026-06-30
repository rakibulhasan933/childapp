package com.childapp.webrtc

import android.content.Context
import android.hardware.display.DisplayManager
import android.hardware.display.VirtualDisplay
import android.media.projection.MediaProjection
import android.os.Build
import android.view.Surface
import org.webrtc.CapturerObserver
import org.webrtc.SurfaceTextureHelper
import org.webrtc.ThreadUtils
import org.webrtc.VideoCapturer
import org.webrtc.VideoFrame
import org.webrtc.VideoSink

/**
 * Custom MediaProjection-based capturer that mirrors the WebRTC screen-capture lifecycle,
 * but is owned by the app instead of react-native-webrtc's built-in ScreenCapturerAndroid path.
 */
class ProjectionScreenCapturer(
    private var mediaProjection: MediaProjection?,
    private val onProjectionStopped: (() -> Unit)? = null,
) : VideoCapturer, VideoSink {

  private val lock = Any()
  private val displayFlags =
      DisplayManager.VIRTUAL_DISPLAY_FLAG_PUBLIC or DisplayManager.VIRTUAL_DISPLAY_FLAG_PRESENTATION

  private var width = 0
  private var height = 0
  private var virtualDisplay: VirtualDisplay? = null
  private var surfaceTextureHelper: SurfaceTextureHelper? = null
  private var capturerObserver: CapturerObserver? = null
  private var isDisposed = false
  private var numCapturedFrames = 0L

  private val mediaProjectionCallback =
      object : MediaProjection.Callback() {
        override fun onStop() {
          cleanupCapture(stopMediaProjection = false, notifyProjectionStopped = true)
        }
      }

  override fun initialize(
      surfaceTextureHelper: SurfaceTextureHelper,
      context: Context,
      capturerObserver: CapturerObserver,
  ) {
    checkNotDisposed()

    synchronized(lock) {
      this.capturerObserver = capturerObserver
      this.surfaceTextureHelper = surfaceTextureHelper
    }
  }

  override fun startCapture(width: Int, height: Int, framerate: Int) {
    checkNotDisposed()

    val helper = synchronized(lock) { surfaceTextureHelper }
      ?: throw RuntimeException("surfaceTextureHelper not set.")
    val observer = synchronized(lock) { capturerObserver }
      ?: throw RuntimeException("capturerObserver not set.")
    val projection = synchronized(lock) { mediaProjection }
      ?: throw RuntimeException("mediaProjection not set.")

    synchronized(lock) {
      this.width = width
      this.height = height
    }

    projection.registerCallback(mediaProjectionCallback, helper.handler)
    updateVirtualDisplay()
    observer.onCapturerStarted(true)
    helper.startListening(this)
  }

  override fun stopCapture() {
    checkNotDisposed()
    val helper = synchronized(lock) { surfaceTextureHelper }
    if (helper == null) {
      cleanupCapture(stopMediaProjection = true, notifyProjectionStopped = false)
      return
    }

    ThreadUtils.invokeAtFrontUninterruptibly(helper.handler) {
      cleanupCapture(stopMediaProjection = true, notifyProjectionStopped = false)
    }
  }

  override fun changeCaptureFormat(width: Int, height: Int, framerate: Int) {
    checkNotDisposed()
    synchronized(lock) {
      this.width = width
      this.height = height
    }

    val helper = synchronized(lock) { surfaceTextureHelper } ?: return
    ThreadUtils.invokeAtFrontUninterruptibly(helper.handler) {
      helper.setTextureSize(width, height)
      val currentDisplay = synchronized(lock) { virtualDisplay }
      if (currentDisplay == null) {
        return@invokeAtFrontUninterruptibly
      }

      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        currentDisplay.resize(width, height, VIRTUAL_DISPLAY_DPI)
        currentDisplay.setSurface(Surface(helper.surfaceTexture))
      } else {
        currentDisplay.release()
        synchronized(lock) {
          virtualDisplay = mediaProjection?.createVirtualDisplay(
              VIRTUAL_DISPLAY_NAME,
              width,
              height,
              VIRTUAL_DISPLAY_DPI,
              displayFlags,
              Surface(helper.surfaceTexture),
              null,
              null,
          )
        }
      }
    }
  }

  override fun dispose() {
    synchronized(lock) {
      if (isDisposed) {
        return
      }
    }

    try {
      stopCapture()
    } catch (_: RuntimeException) {
      // The capturer may already be torn down by the time dispose runs.
    } finally {
      synchronized(lock) {
        isDisposed = true
      }
    }
  }

  override fun isScreencast(): Boolean = true

  override fun onFrame(frame: VideoFrame) {
    synchronized(lock) {
      numCapturedFrames += 1
      capturerObserver?.onFrameCaptured(frame)
    }
  }

  fun getNumCapturedFrames(): Long = synchronized(lock) { numCapturedFrames }

  private fun updateVirtualDisplay() {
    val helper = synchronized(lock) { surfaceTextureHelper }
      ?: throw RuntimeException("surfaceTextureHelper not set.")
    val projection = synchronized(lock) { mediaProjection }
      ?: throw RuntimeException("mediaProjection not set.")
    val currentWidth = synchronized(lock) { width }
    val currentHeight = synchronized(lock) { height }

    helper.setTextureSize(currentWidth, currentHeight)

    synchronized(lock) {
      if (virtualDisplay == null || Build.VERSION.SDK_INT < Build.VERSION_CODES.S) {
        virtualDisplay?.release()
        virtualDisplay = projection.createVirtualDisplay(
            VIRTUAL_DISPLAY_NAME,
            currentWidth,
            currentHeight,
            VIRTUAL_DISPLAY_DPI,
            displayFlags,
            Surface(helper.surfaceTexture),
            null,
            null,
        )
      } else {
        virtualDisplay?.resize(currentWidth, currentHeight, VIRTUAL_DISPLAY_DPI)
        virtualDisplay?.setSurface(Surface(helper.surfaceTexture))
      }
    }
  }

  private fun cleanupCapture(
      stopMediaProjection: Boolean,
      notifyProjectionStopped: Boolean,
  ) {
    val helper = synchronized(lock) { surfaceTextureHelper }
    val observer = synchronized(lock) { capturerObserver }

    if (helper != null) {
      helper.stopListening()
    }
    observer?.onCapturerStopped()

    synchronized(lock) {
      virtualDisplay?.release()
      virtualDisplay = null

      if (stopMediaProjection) {
        mediaProjection?.unregisterCallback(mediaProjectionCallback)
        mediaProjection?.stop()
      }

      mediaProjection = null
    }

    if (notifyProjectionStopped) {
      onProjectionStopped?.invoke()
    }
  }

  private fun checkNotDisposed() {
    synchronized(lock) {
      if (isDisposed) {
        throw RuntimeException("capturer is disposed.")
      }
    }
  }

  private companion object {
    private const val VIRTUAL_DISPLAY_NAME = "WebRTC_ScreenCapture"
    private const val VIRTUAL_DISPLAY_DPI = 400
  }
}
