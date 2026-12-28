#include <Security/Security.h>

// The legacy file keychain ignores LAContext on some macOS releases.
// Restrict the process-wide switch to the serialized XPC service.
#pragma clang diagnostic push
#pragma clang diagnostic ignored "-Wdeprecated-declarations"
static inline OSStatus nekoInteraction(Boolean enabled) {
    return SecKeychainSetUserInteractionAllowed(enabled);
}
#pragma clang diagnostic pop
