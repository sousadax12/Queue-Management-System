package pro.joaosousa.queuedisplay.update

import android.os.SystemClock
import dagger.Binds
import dagger.Module
import dagger.Provides
import dagger.hilt.InstallIn
import dagger.hilt.components.SingletonComponent

/**
 * The updater's seams. Each app adds its own [UpdateConfig] in a module of its own; tests uninstall
 * both and bind fakes.
 */
@Module
@InstallIn(SingletonComponent::class)
abstract class UpdateModule {

    @Binds
    abstract fun transport(impl: HttpUpdateTransport): UpdateTransport

    @Binds
    abstract fun installer(impl: PackageInstallerApkInstaller): ApkInstaller

    companion object {
        @Provides
        fun clock(): UpdateClock = UpdateClock { SystemClock.elapsedRealtime() }
    }
}
