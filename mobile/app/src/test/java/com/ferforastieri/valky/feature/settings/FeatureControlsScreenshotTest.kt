package com.ferforastieri.valky.feature.settings

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.ferforastieri.valky.R
import com.ferforastieri.valky.ScreenshotTest
import com.ferforastieri.valky.core.design.ValkyTheme
import com.ferforastieri.valky.core.model.FeatureFlags
import com.ferforastieri.valky.core.model.FeatureSettings
import com.ferforastieri.valky.core.model.PersonalFeatures
import com.github.takahirom.roborazzi.captureRoboImage
import org.junit.Rule
import org.junit.Test
import org.junit.experimental.categories.Category
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** Capturas da área Controles: seis chaves para o admin e três para o membro. */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [34], qualifiers = "pt-rBR-w411dp-h891dp-xxhdpi", application = android.app.Application::class)
@Category(ScreenshotTest::class)
class FeatureControlsScreenshotTest {
    init { java.util.Locale.setDefault(java.util.Locale("pt", "BR")) }

    @get:Rule val compose = createComposeRule()

    private fun sample() = FeatureSettings(
        lights = true,
        tv = false,
        camera = true,
        location = true,
        notifications = true,
        alerts = false,
        personal = PersonalFeatures(location = true, notifications = false, alerts = true),
        effective = FeatureFlags(lights = true, tv = false, camera = true, location = true, notifications = true, alerts = false),
    )

    private fun capture(name: String, mode: String, admin: Boolean) {
        compose.setContent {
            ValkyTheme(mode = mode) {
                Surface(Modifier.fillMaxSize(), color = MaterialTheme.colorScheme.background) {
                    Column(Modifier.padding(20.dp)) {
                        Text(
                            stringResource(R.string.feature_controls),
                            style = MaterialTheme.typography.titleLarge,
                            fontWeight = FontWeight.SemiBold,
                        )
                        Spacer(Modifier.height(18.dp))
                        FeatureControlsContent(
                            admin = admin,
                            settings = sample(),
                            loading = false,
                            saving = false,
                            error = null,
                            onToggle = { _, _ -> },
                            onRetry = {},
                        )
                    }
                }
            }
        }
        compose.onRoot().captureRoboImage("build/screenshots/$name.png")
    }

    @Test fun adminClaro() = capture("controls-admin-light", "light", true)
    @Test fun adminEscuro() = capture("controls-admin-dark", "dark", true)
    @Test fun membroClaro() = capture("controls-member-light", "light", false)
    @Test fun membroEscuro() = capture("controls-member-dark", "dark", false)
}
