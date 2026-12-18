package pro.joaosousa.queuedisplay.operator.update

import android.content.Context
import android.content.pm.PackageInfo
import androidx.test.core.app.ApplicationProvider
import java.io.File
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf

/** The checks made before Android is asked to install anything. */
@RunWith(RobolectricTestRunner::class)
class PackageInstallerApkInstallerTest {

    @get:Rule
    val temp = TemporaryFolder()

    private val context: Context = ApplicationProvider.getApplicationContext()
    private val installer by lazy { PackageInstallerApkInstaller(context, UpdateFixtures.config(temp.root, versionCode = 1001)) }

    private fun apk(packageName: String?, versionCode: Long): File {
        val file = temp.newFile("operator-$versionCode.apk").apply { writeBytes(UpdateFixtures.APK) }
        if (packageName != null) {
            val info = PackageInfo().apply {
                this.packageName = packageName
                longVersionCode = versionCode
            }
            shadowOf(context.packageManager).setPackageArchiveInfo(file.path, info)
        }
        return file
    }

    private fun sessions() = context.packageManager.packageInstaller.allSessions

    private fun assertRefused(apk: File, because: String) {
        val result = runBlocking { installer.install(apk) }

        assertTrue(result.toString(), result is InstallResult.Failed && because in result.reason)
        assertEquals("no install session was opened", emptyList<Any>(), sessions())
    }

    @Test
    fun `a file that is not an APK is refused`() = assertRefused(apk(packageName = null, versionCode = 1007), "is not an APK")

    @Test
    fun `another app's APK is refused`() = assertRefused(apk("com.example.other", 1007), "not this app")

    @Test
    fun `the running version and older ones are refused`() {
        assertRefused(apk(context.packageName, 1001), "not newer")
        assertRefused(apk(context.packageName, 900), "not newer")
    }
}
