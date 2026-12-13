package com.ferforastieri.valky.navigation

import androidx.compose.runtime.mutableStateOf
import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.performClick
import com.ferforastieri.valky.ScreenshotTest
import com.ferforastieri.valky.core.design.ValkyTheme
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.experimental.categories.Category
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], qualifiers = "pt-rBR-w320dp-h640dp", application = android.app.Application::class)
@Category(ScreenshotTest::class)
class MemberDockTest {
    @get:Rule val compose = createComposeRule()

    @Test fun dockReflowsWithoutLeavingADeviceShortcut() {
        val none = moduleAccess(false, null)
        val access = mutableStateOf(none)
        val opened = mutableListOf<String>()
        compose.setContent {
            ValkyTheme(mode = "light") { MemberDock(access.value, "overview") { opened.add(it) } }
        }
        fun checkRoutes(vararg routes: String) {
            val buttons = compose.onAllNodes(hasClickAction())
            buttons.assertCountEquals(routes.size)
            opened.clear()
            routes.indices.forEach { buttons[it].performClick() }
            compose.runOnIdle { assertEquals(routes.toList(), opened) }
        }
        checkRoutes("overview", "profile", "settings")
        compose.runOnIdle { access.value = moduleAccess(true, null) }
        checkRoutes("overview", "people", "devices", "profile", "settings")
        compose.runOnIdle { access.value = none.copy(location = true) }
        checkRoutes("overview", "people", "profile", "settings")
        compose.runOnIdle { access.value = none.copy(tv = true) }
        checkRoutes("overview", "devices", "profile", "settings")
    }
}
