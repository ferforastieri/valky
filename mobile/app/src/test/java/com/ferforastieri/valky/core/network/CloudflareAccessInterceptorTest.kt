package com.ferforastieri.valky.core.network

import com.ferforastieri.valky.core.security.CloudflareAccess
import com.sun.net.httpserver.HttpServer
import java.net.InetSocketAddress
import okhttp3.OkHttpClient
import okhttp3.Request
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Before
import org.junit.Test

class CloudflareAccessInterceptorTest {
    private lateinit var server: HttpServer
    private var receivedClientId: String? = null
    private var receivedClientSecret: String? = null

    @Before
    fun start() {
        server = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)
        server.createContext("/") { exchange ->
            receivedClientId = exchange.requestHeaders.getFirst(CloudflareAccess.HEADER_CLIENT_ID)
            receivedClientSecret = exchange.requestHeaders.getFirst(CloudflareAccess.HEADER_CLIENT_SECRET)
            val body = """{"success":true}""".toByteArray()
            exchange.sendResponseHeaders(200, body.size.toLong())
            exchange.responseBody.use { it.write(body) }
        }
        server.start()
    }

    @After
    fun stop() {
        server.stop(0)
    }

    private fun serverUrl() = "http://127.0.0.1:${server.address.port}"

    private fun request(access: CloudflareAccess?) {
        val client = OkHttpClient.Builder()
            .addInterceptor(CloudflareAccessInterceptor { access })
            .build()
        client.newCall(Request.Builder().url("${serverUrl()}/api/v1/health").build()).execute().use { }
    }

    @Test
    fun `adds access headers for the configured server`() {
        request(CloudflareAccess(serverUrl(), "client-id:client-secret"))

        assertEquals("client-id", receivedClientId)
        assertEquals("client-secret", receivedClientSecret)
    }

    @Test
    fun `accepts the two lines shown by cloudflare`() {
        request(
            CloudflareAccess(
                serverUrl(),
                "CF-Access-Client-Id: client-id\nCF-Access-Client-Secret: client-secret",
            ),
        )

        assertEquals("client-id", receivedClientId)
        assertEquals("client-secret", receivedClientSecret)
    }

    @Test
    fun `does not send the token to another host`() {
        request(CloudflareAccess("http://127.0.0.1:1", "client-id:client-secret"))

        assertNull(receivedClientId)
        assertNull(receivedClientSecret)
    }

    @Test
    fun `does not send a half pasted token`() {
        request(CloudflareAccess(serverUrl(), "CF-Access-Client-Id: client-id"))

        assertNull(receivedClientId)
        assertNull(receivedClientSecret)
    }
}
