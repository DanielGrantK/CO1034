const cacheName = 'Lynx-Trail';
const filesToCache = [
    'index.html',
    'css/style.css',
    'app.html',
    'css/appstyle.css',
    'js/appscript.js',
    'images/logo.png',
    'manifest.json'
];
//Start the service worker and cache all of the app's content.
self.addEventListener('install', function(e) {
    self.skipWaiting(); //turn on the new version right away
    e.waitUntil(
        caches.open(cacheName).then(function(cache) {
            return cache.addAll(filesToCache);
        })
    );
});
//take control of already open pages
self.addEventListener('activate', function(e) {
    e.waitUntil(self.clients.claim());
});
// always get the fresh file, use the cache only when the app is offline.
self.addEventListener('fetch', function(e) {
    e.respondWith(
        fetch(e.request).catch(function() {
            return caches.match(e.request);
        })
    );
});