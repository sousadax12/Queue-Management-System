package pro.joaosousa.queuedisplay.operator

import android.app.Application
import android.content.Intent
import androidx.test.core.app.ApplicationProvider
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNull
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

/** The receiver opens the operator activity on boot, and only on boot. */
@RunWith(RobolectricTestRunner::class)
@Config(application = Application::class)
class BootReceiverTest {

    private val app: Application = ApplicationProvider.getApplicationContext()

    @Test
    fun `boot opens the operator activity in a new task`() {
        for (action in BootReceiver.BOOT_ACTIONS) {
            BootReceiver().onReceive(app, Intent(action))

            val started = shadowOf(app).nextStartedActivity
            assertEquals(OperatorActivity::class.java.name, started.component?.className)
            assertNotEquals(0, started.flags and Intent.FLAG_ACTIVITY_NEW_TASK)
        }
    }

    @Test
    fun `any other broadcast starts nothing`() {
        BootReceiver().onReceive(app, Intent(Intent.ACTION_LOCKED_BOOT_COMPLETED))
        BootReceiver().onReceive(app, Intent())

        assertNull(shadowOf(app).nextStartedActivity)
    }
}
