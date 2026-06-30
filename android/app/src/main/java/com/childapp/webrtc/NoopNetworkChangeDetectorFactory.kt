package com.childapp.webrtc

import android.content.Context
import org.webrtc.NetworkChangeDetector
import org.webrtc.NetworkChangeDetector.ConnectionType
import org.webrtc.NetworkChangeDetector.NetworkInformation
import org.webrtc.NetworkChangeDetector.Observer
import org.webrtc.NetworkChangeDetectorFactory

class NoopNetworkChangeDetectorFactory : NetworkChangeDetectorFactory {
  override fun create(observer: Observer, context: Context): NetworkChangeDetector {
    return NoopNetworkChangeDetector()
  }

  private class NoopNetworkChangeDetector : NetworkChangeDetector {
    override fun getCurrentConnectionType(): ConnectionType = ConnectionType.CONNECTION_UNKNOWN

    override fun supportNetworkCallback(): Boolean = false

    override fun getActiveNetworkList(): List<NetworkInformation> = emptyList()

    override fun destroy() = Unit
  }
}
