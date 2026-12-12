package com.ferforastieri.valky.core.network

import android.content.Context
import com.ferforastieri.valky.R
import com.ferforastieri.valky.core.security.CloudflareAccessStore
import com.ferforastieri.valky.core.security.SessionStore
import dagger.Module
import dagger.Provides
import dagger.hilt.InstallIn
import dagger.hilt.android.qualifiers.ApplicationContext
import dagger.hilt.components.SingletonComponent
import javax.inject.Singleton

@Module @InstallIn(SingletonComponent::class)
object AppModule {
    @Provides @Singleton fun api(
        session: SessionStore,
        cloudflare: CloudflareAccessStore,
        @ApplicationContext context: Context,
    ) = ValkyApi(
        session = { session.get() },
        cloudflare = { cloudflare.get() },
        accessRejectedMessage = context.getString(R.string.cloudflare_access_rejected),
    )
}
