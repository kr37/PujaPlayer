// How the shell's own requests (pages.rs, offering.rs, pcloud.rs) are
// encrypted: one place, so that every ureq agent asks here.
//
// On an iPhone or iPad it is Apple's own TLS, with the system's trusted roots
// (shell 2.15.2). Elsewhere it is rustls, built into the app, as it was
// everywhere before. The reason is the App Store's encryption questions
// (desktop/PLAN-stores.md): an app that uses only the system's encryption
// needs no papers, while one that brings its own, however standard, is asked
// for a French declaration before it can be offered in France.
use ureq::tls::TlsConfig;

pub fn tls() -> TlsConfig {
    #[cfg(target_os = "ios")]
    { TlsConfig::builder().provider(ureq::tls::TlsProvider::NativeTls).root_certs(ureq::tls::RootCerts::PlatformVerifier).build() }
    #[cfg(not(target_os = "ios"))]
    { TlsConfig::default() }
}
