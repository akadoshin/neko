#import <Cocoa/Cocoa.h>
#import <Sparkle/Sparkle.h>

// Drive a scheduled check without waiting for the normal six-hour interval.
@interface Probe : NSObject <NSApplicationDelegate, SPUUpdaterDelegate>
@property (strong) SPUStandardUpdaterController *controller;
@property BOOL verified;
@property BOOL downloaded;
@end

@implementation Probe
- (void)applicationDidFinishLaunching:(NSNotification *)notification {
    NSBundle *bundle = NSBundle.mainBundle;
    if (![bundle.bundleIdentifier hasPrefix:@"local.test.sparkleprobe."] ||
        ![[bundle objectForInfoDictionaryKey:@"SUFeedURL"] hasPrefix:@"http://127.0.0.1:"] ||
        [[bundle objectForInfoDictionaryKey:@"CFBundleVersion"] integerValue] != PROBE_BUILD) exit(2);
    self.controller = [[SPUStandardUpdaterController alloc] initWithStartingUpdater:NO updaterDelegate:self userDriverDelegate:nil];
    SPUUpdater *updater = self.controller.updater;
    NSError *error = nil;
    if (![updater startUpdater:&error] || !updater.automaticallyChecksForUpdates || !updater.automaticallyDownloadsUpdates) {
        NSLog(@"Automatic updates unavailable: %@", error);
        exit(3);
    }
    [updater checkForUpdatesInBackground];
}

- (void)updater:(SPUUpdater *)updater didFinishLoadingAppcast:(SUAppcast *)feed {
    self.verified = feed.signingValidationStatus == SPUAppcastSigningValidationStatusSucceeded &&
                    feed.items.count == 1 && [feed.items.firstObject.versionString isEqual:@"2"];
    if (!self.verified) exit(4);
}

- (void)updater:(SPUUpdater *)updater didDownloadUpdate:(SUAppcastItem *)item {
    self.downloaded = [item.versionString isEqual:@"2"];
}

- (BOOL)updater:(SPUUpdater *)updater willInstallUpdateOnQuit:(SUAppcastItem *)item
        immediateInstallationBlock:(void (^)(void))install {
    if (!self.verified || !self.downloaded || PROBE_BUILD != 1 || ![item.versionString isEqual:@"2"]) exit(5);
    puts("ready-on-quit");
    fflush(stdout);
    // Never invoke the immediate installer. Sparkle must respond to a normal quit.
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW, 2 * NSEC_PER_SEC), dispatch_get_main_queue(), ^{ [NSApp terminate:nil]; });
    return NO;
}

- (void)updater:(SPUUpdater *)updater didAbortWithError:(NSError *)error {
    if (PROBE_BUILD == 2 && self.verified && error.code == SUNoUpdateError &&
        [error.userInfo[SPUNoUpdateFoundReasonKey] integerValue] == SPUNoUpdateFoundReasonOnLatestVersion) {
        puts("already-current");
        exit(0);
    }
    // The installer wraps the underlying validation error in SUInstallationError.
    for (NSError *cause = error; cause != nil; cause = cause.userInfo[NSUnderlyingErrorKey]) {
        if (PROBE_BUILD == 1 && self.verified && self.downloaded && [cause.domain isEqual:SUSparkleErrorDomain] &&
            (cause.code == SUSignatureError || cause.code == SUValidationError)) {
            puts("signature-rejected");
            exit(0);
        }
    }
    NSLog(@"Sparkle update failed: %@ %@", error, error.userInfo);
    exit(6);
}
@end

int main(void) {
    @autoreleasepool {
        NSApplication *app = NSApplication.sharedApplication;
        __attribute__((objc_precise_lifetime)) Probe *probe = [Probe new];
        app.delegate = probe;
        [app run];
    }
    return 0;
}
