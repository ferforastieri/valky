package com.ferforastieri.valky.core.security

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import dagger.hilt.android.qualifiers.ApplicationContext
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec
import javax.inject.Inject
import javax.inject.Singleton
import okhttp3.HttpUrl
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull

/**
 * Token do Cloudflare Access, sempre associado ao servidor que ele libera.
 * O valor colado na tela é único; quando vem no formato
 * `client-id:client-secret`, os dois headers do Access são montados aqui.
 */
data class CloudflareAccess(val baseUrl: String, val token: String) {
    fun headers(): Map<String, String> = parseServiceToken(token)
        ?.let { (clientId, clientSecret) ->
            mapOf(
                HEADER_CLIENT_ID to clientId,
                HEADER_CLIENT_SECRET to clientSecret,
            )
        }
        .orEmpty()

    /** Não envia token para outro host, mesmo que a URL seja absoluta. */
    fun matches(url: HttpUrl): Boolean = matchesBase(url.toString())

    fun matchesBase(baseUrl: String): Boolean {
        val saved = this.baseUrl.trimEnd('/').toHttpUrlOrNull() ?: return false
        val target = baseUrl.trimEnd('/').toHttpUrlOrNull() ?: return false
        return saved.scheme == target.scheme && saved.host == target.host && saved.port == target.port
    }

    companion object {
        const val HEADER_CLIENT_ID = "CF-Access-Client-Id"
        const val HEADER_CLIENT_SECRET = "CF-Access-Client-Secret"

        /**
         * O Service Token do Cloudflare Access tem dois valores. A tela usa um
         * campo só e aceita o par em uma linha (`id:secret`) ou nas duas linhas
         * que o Cloudflare mostra, com os nomes dos headers.
         */
        fun parseServiceToken(token: String): Pair<String, String>? {
            val trimmed = token.trim()
            if (trimmed.isEmpty()) return null

            val headerStyle = trimmed.lineSequence().any { line ->
                val key = line.trim().substringBefore(':', "").trim()
                key.equals(HEADER_CLIENT_ID, ignoreCase = true) ||
                    key.equals(HEADER_CLIENT_SECRET, ignoreCase = true)
            }
            if (headerStyle) {
                var clientId: String? = null
                var clientSecret: String? = null
                trimmed.lineSequence().forEach { line ->
                    val trimmedLine = line.trim()
                    val separator = trimmedLine.indexOf(':')
                    if (separator <= 0) return@forEach
                    val key = trimmedLine.substring(0, separator).trim()
                    val value = trimmedLine.substring(separator + 1).trim()
                    when {
                        key.equals(HEADER_CLIENT_ID, ignoreCase = true) -> clientId = value
                        key.equals(HEADER_CLIENT_SECRET, ignoreCase = true) -> clientSecret = value
                    }
                }
                return if (!clientId.isNullOrBlank() && !clientSecret.isNullOrBlank()) {
                    clientId to clientSecret
                } else {
                    null
                }
            }

            if (trimmed.contains('\n')) return null
            val separator = trimmed.indexOf(':')
            if (separator <= 0 || separator == trimmed.length - 1) return null
            val clientId = trimmed.substring(0, separator).trim()
            val clientSecret = trimmed.substring(separator + 1).trim()
            if (clientId.isEmpty() || clientSecret.isEmpty()) return null
            return clientId to clientSecret
        }
    }
}

/**
 * Guarda o token do Access cifrado com uma chave do AndroidKeyStore, no mesmo
 * padrão da sessão. O token nunca fica em texto puro no SharedPreferences.
 */
@Singleton
class CloudflareAccessStore @Inject constructor(@ApplicationContext context: Context) {
    private val prefs = context.getSharedPreferences("secure_cloudflare_access", Context.MODE_PRIVATE)
    private val keyAlias = "valky_cloudflare_access_v1"

    fun get(): CloudflareAccess? {
        val base = prefs.getString("base", null) ?: return null
        val stored = prefs.getString("token", null) ?: return null
        val token = runCatching { decrypt(stored) }.getOrElse {
            // Chave do Keystore regenerada ou backup restaurado: o token antigo
            // não decifra e é descartado em vez de derrubar o app.
            clear()
            return null
        }
        return CloudflareAccess(base, token)
    }

    fun getFor(baseUrl: String): CloudflareAccess? = get()?.takeIf { it.matchesBase(baseUrl) }

    fun save(baseUrl: String, token: String) {
        prefs.edit()
            .putString("base", baseUrl.trimEnd('/'))
            .putString("token", encrypt(token.trim()))
            .apply()
    }

    /**
     * Associa o token ao servidor que acabou de autenticar. Com token novo,
     * salva. Sem token, mantém o token do mesmo servidor e descarta o de outro.
     */
    fun bindTo(baseUrl: String, token: String?) {
        val base = baseUrl.trimEnd('/')
        if (!token.isNullOrBlank()) {
            save(base, token)
            return
        }
        val existing = get() ?: return
        if (!existing.matchesBase(base)) clear()
    }

    fun clear() {
        prefs.edit().remove("token").remove("base").apply()
    }

    private fun key(): SecretKey {
        val store = java.security.KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        (store.getKey(keyAlias, null) as? SecretKey)?.let { return it }
        val generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
        generator.init(
            KeyGenParameterSpec.Builder(
                keyAlias,
                KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT,
            )
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .build(),
        )
        return generator.generateKey()
    }

    private fun encrypt(value: String): String {
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, key())
        return Base64.encodeToString(cipher.iv + cipher.doFinal(value.toByteArray()), Base64.NO_WRAP)
    }

    private fun decrypt(value: String): String {
        val bytes = Base64.decode(value, Base64.NO_WRAP)
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.DECRYPT_MODE, key(), GCMParameterSpec(128, bytes.copyOfRange(0, 12)))
        return String(cipher.doFinal(bytes.copyOfRange(12, bytes.size)))
    }
}
