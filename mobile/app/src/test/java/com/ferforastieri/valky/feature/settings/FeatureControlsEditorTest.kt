package com.ferforastieri.valky.feature.settings

import com.ferforastieri.valky.core.model.FeatureSettings
import com.ferforastieri.valky.core.model.TrackedPerson
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import org.junit.Assert.*
import org.junit.Test

@OptIn(ExperimentalCoroutinesApi::class)
class FeatureControlsEditorTest {
    private val member = TrackedPerson(id = "member", name = "Member")

    @Test fun reopenReadsEachPanelChangeAndSavesCurrentRevision() = runTest {
        var remote = member
        var reads = 0
        var saved: TrackedPerson? = null
        val editor = FeatureControlsEditor(
            this, { reads++; FeatureSettings() }, { remote },
            { error("unexpected write") }, { saved = it; it },
        )
        for (profile in listOf(
            member,
            member.copy(notifyCamera = false),
            member,
            member.copy(notifyLocation = false),
            member.copy(notifyLocation = false, notificationRevision = 2),
        )) {
            remote = profile
            editor.refresh()
            assertNull(editor.state.value.profile)
            runCurrent()
            val state = editor.state.value
            assertTrue(state.settings!!.notifications)
            assertEquals(profile.notifyCamera, state.notifyCamera)
            assertEquals(profile.notifyLocation, state.notifyLocation)
            assertEquals(profile.notificationRevision, state.profile!!.notificationRevision)
        }
        assertEquals(5, reads)
        editor.setNotificationOption("camera", false)
        runCurrent()
        assertEquals(remote.copy(notifyCamera = false), saved)
    }

    @Test fun missingOrFailedProfileBlocksBothWritesUntilRetry() = runTest {
        var remote: TrackedPerson? = member
        var fail = false
        var writes = 0
        val editor = FeatureControlsEditor(
            this, { FeatureSettings() }, { if (fail) error("offline") else remote },
            { writes++; FeatureSettings() }, { writes++; it },
        )
        fun blocked() {
            assertNull(editor.state.value.settings)
            assertFalse(editor.state.value.notifyCamera)
            assertFalse(editor.state.value.notifyLocation)
            editor.setFeature("notifications", false)
            editor.setNotificationOption("camera", true)
        }
        editor.refresh()
        runCurrent()
        remote = null
        editor.refresh()
        assertTrue(editor.state.value.loading)
        blocked()
        runCurrent()
        assertFalse(editor.state.value.loading)
        blocked()
        runCurrent()
        fail = true
        editor.refresh()
        runCurrent()
        blocked()
        runCurrent()
        assertEquals(0, writes)
        fail = false
        remote = member.copy(notifyCamera = false, notificationRevision = 5)
        editor.refresh()
        runCurrent()
        assertEquals(remote, editor.state.value.profile)
        editor.setNotificationOption("location", false)
        runCurrent()
        assertEquals(1, writes)
        remote = member.copy(notificationRevision = 6)
        editor.setNotificationOption("camera", true)
        runCurrent()
        assertEquals(1, writes)
        assertNull(editor.state.value.settings)
    }
}
