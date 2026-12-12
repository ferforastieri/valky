package com.ferforastieri.valky.core.network

import com.ferforastieri.valky.core.security.CloudflareAccess
import okhttp3.Interceptor
import okhttp3.Response

/**
 * Injeta os headers do Cloudflare Access em qualquer cliente OkHttp do app:
 * API (Ktor), mídia, WebSocket e WHEP. O token salvo só vale para o servidor
 * ao qual foi associado.
 */
class CloudflareAccessInterceptor(
    private val credentials: () -> CloudflareAccess?,
) : Interceptor {
    override fun intercept(chain: Interceptor.Chain): Response {
        val access = credentials() ?: return chain.proceed(chain.request())
        val headers = access.headers()
        if (headers.isEmpty() || !access.matches(chain.request().url)) {
            return chain.proceed(chain.request())
        }
        val request = chain.request().newBuilder().apply {
            headers.forEach { (name, value) -> header(name, value) }
        }.build()
        return chain.proceed(request)
    }
}
