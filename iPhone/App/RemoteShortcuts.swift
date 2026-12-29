import AppIntents

struct RemoteShortcuts:AppShortcutsProvider {
    static var appShortcuts:[AppShortcut] {
        AppShortcut(intent:OpenRemoteIntent(),phrases:["Open the TV remote in \(.applicationName)","Abre el mando de \(.applicationName)"],shortTitle:"Neko TV",systemImageName:"av.remote.fill")
    }
}
