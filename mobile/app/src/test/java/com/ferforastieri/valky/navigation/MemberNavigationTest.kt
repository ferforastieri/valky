package com.ferforastieri.valky.navigation

import com.ferforastieri.valky.core.model.FeatureFlags
import com.ferforastieri.valky.core.model.FeatureSettings
import org.junit.Assert.*
import org.junit.Test

class MemberNavigationTest {
    private val restricted = FeatureFlags(false, false, false, false, false, false)
    private val routes = listOf("devices", "cameras", "camera/{id}", "remote/{id}", "lights",
        "light/{id}", "people", "person/{id}", "events", "event/{id}")

    @Test fun openingWithNoModulesKeepsAccountAndSettings() {
        for (settings in listOf(null, FeatureSettings(effective = restricted))) {
            val access = moduleAccess(false, settings)
            assertFalse(access.devices)
            assertTrue(routes.none(access::allows))
            for (route in listOf("overview", "settings", "profile")) assertEquals(route, access.destination(route))
            assertTrue(routes.all(moduleAccess(true, settings)::allows))
        }
    }

    @Test fun revokeAndRestoreWhileBrowsingAndReturningFromDetails() {
        val full = moduleAccess(false, FeatureSettings())
        val tvOnly = moduleAccess(false, FeatureSettings(effective = restricted.copy(tv = true)))
        assertTrue(tvOnly.devices)
        for (route in routes) {
            assertEquals(route, full.destination(route))
            val target = tvOnly.destination(route)
            assertEquals(if (route in listOf("devices", "remote/{id}")) route else "overview", target)
            assertEquals(target, full.destination(target))
            assertTrue(full.allows(route))
        }
    }

    @Test fun deviceEntryFollowsEveryCombinationOfModules() {
        for (mask in 0..63) {
            fun enabled(bit: Int) = mask and bit != 0
            val flags = FeatureFlags(enabled(1), enabled(2), enabled(4), enabled(8), enabled(16), enabled(32))
            val access = moduleAccess(false, FeatureSettings(effective = flags))
            assertEquals(mask and 7 != 0, access.allows("devices"))
            assertEquals(flags.camera, access.allows("camera/{id}"))
            assertEquals(flags.lights, access.allows("light/{id}"))
            assertEquals(flags.tv, access.allows("remote/{id}"))
            assertEquals(flags.location, access.allows("people"))
            assertEquals(flags.notifications, access.allows("events"))
            assertEquals(flags.alerts, access.alerts)
        }
    }
}
