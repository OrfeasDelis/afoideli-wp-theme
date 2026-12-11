<?php
/**
 * Installs the test WordPress from the command line (there is no WP-CLI here): wp_install(), the addresses, the
 * permalink structure, three pieces of content, and the theme as tools/wp/setup.mjs asks.
 *
 *   php tools/wp/install.php '<json>'   with { wpDir, url, passwordFile, theme: "link"|"zip"|"none", zip, permalink }
 *
 * Also: php tools/wp/install.php '{"wpDir":…,"url":…,"action":"upload","zip":…,"overwrite":"update-theme"}' installs
 * a zip through Theme_Upgrader with the upload skin, as wp-admin/update.php?action=upload-theme does.
 *
 * @package afoideli
 */

if ( PHP_SAPI !== 'cli' ) {
	exit( 1 );
}

$afd = json_decode( $argv[1] ?? '', true );
if ( ! is_array( $afd ) || empty( $afd['wpDir'] ) || empty( $afd['url'] ) ) {
	fwrite( STDERR, "usage: php install.php '<json>'\n" );
	exit( 2 );
}

$afd_url = parse_url( $afd['url'] );
$_SERVER['HTTP_HOST']       = $afd_url['host'] . ( isset( $afd_url['port'] ) ? ':' . $afd_url['port'] : '' );
$_SERVER['SERVER_NAME']     = $afd_url['host'];
$_SERVER['SERVER_PORT']     = (string) ( $afd_url['port'] ?? 80 );
$_SERVER['REQUEST_URI']     = ( $afd_url['path'] ?? '' ) . '/wp-admin/install.php';
$_SERVER['REQUEST_METHOD']  = 'GET';
$_SERVER['SERVER_PROTOCOL'] = 'HTTP/1.1';
$_SERVER['REMOTE_ADDR']     = '127.0.0.1';

$afd_action = $afd['action'] ?? 'install';
if ( 'install' === $afd_action ) {
	define( 'WP_INSTALLING', true );
}
require rtrim( $afd['wpDir'], '/' ) . '/wp-load.php';
require_once ABSPATH . 'wp-admin/includes/upgrade.php';
require_once ABSPATH . 'wp-admin/includes/file.php';
require_once ABSPATH . 'wp-admin/includes/misc.php';
require_once ABSPATH . 'wp-admin/includes/class-wp-upgrader.php';

/**
 * Installs a theme zip as an upload from wp-admin would: Theme_Upgrader with Theme_Installer_Skin.
 *
 * @param string $zip       Path of the zip.
 * @param string $overwrite "" for a new theme, "update-theme" to replace an installed one.
 * @return array [ ok, messages ]
 */
function afd_upload_theme( $zip, $overwrite ) {
	wp_set_current_user( 1 );
	$skin     = new Theme_Installer_Skin(
		array(
			'type'      => 'upload',
			'title'     => 'Installing theme from uploaded file',
			'nonce'     => 'theme-upload',
			'url'       => 'update.php?action=upload-theme',
			'overwrite' => $overwrite,
		)
	);
	$upgrader = new Theme_Upgrader( $skin );
	$started  = microtime( true );
	ob_start();
	$result = $upgrader->install( $zip, array( 'overwrite_package' => $overwrite ) );
	$output = ob_get_clean();
	$text   = trim( preg_replace( '/\s+/', ' ', wp_strip_all_tags( $output ) ) );
	return array( true === $result, $text, is_wp_error( $result ) ? $result->get_error_message() : '', round( microtime( true ) - $started, 2 ) );
}

if ( 'upload' === $afd_action ) {
	list( $afd_ok, $afd_text, $afd_error, $afd_seconds ) = afd_upload_theme( $afd['zip'], $afd['overwrite'] ?? '' );
	echo "\nAFD-RESULT ", wp_json_encode( array( 'ok' => $afd_ok, 'seconds' => $afd_seconds, 'error' => $afd_error, 'unzip' => class_exists( 'ZipArchive' ) ? 'ZipArchive' : 'PclZip', 'version' => wp_get_theme( 'afoideli' )->get( 'Version' ) ) ), "\n";
	exit( $afd_ok ? 0 : 1 );
}

if ( 'activate' === $afd_action ) {
	switch_theme( $afd['stylesheet'] );
	echo wp_get_theme()->get_stylesheet(), "\n";
	exit( 0 );
}

if ( 'permalink' === $afd_action ) {
	global $wp_rewrite;
	$wp_rewrite->set_permalink_structure( (string) $afd['permalink'] );
	echo 'permalink_structure=', get_option( 'permalink_structure' ), "\n";
	exit( 0 );
}

// The installation.
$afd_password = trim( file_get_contents( $afd['passwordFile'] ) );
$afd_result   = wp_install( 'Afoi Deli (test)', 'admin', 'admin@example.test', true, '', wp_slash( $afd_password ) );
if ( empty( $afd_result['user_id'] ) ) {
	fwrite( STDERR, "wp_install() failed\n" );
	exit( 1 );
}
update_option( 'siteurl', $afd['url'] );
update_option( 'home', $afd['url'] );
update_option( 'timezone_string', 'Europe/Athens' );

// The permalink structure, as Settings, Permalinks would set it, but without flushing the rewrite rules: the router
// must not need them.
global $wp_rewrite;
$wp_rewrite->set_permalink_structure( (string) ( $afd['permalink'] ?? '/%postname%/' ) );

// A page in Greek, a page in English (under a page whose slug is "en", so its address is /en/about-us/) and a post.
$afd_greek = <<<'HTML'
<!-- wp:paragraph -->
<p>Η σελίδα αυτή γράφτηκε στον επεξεργαστή του WordPress, για να δούμε πώς στέκεται ένα κείμενο μέσα στο πλαίσιο του ιστότοπου.</p>
<!-- /wp:paragraph -->

<!-- wp:heading -->
<h2 class="wp-block-heading">Τα showroom μας</h2>
<!-- /wp:heading -->

<!-- wp:paragraph -->
<p>Δύο χώροι, στο Περιστέρι και στο Κολωνάκι, με υλικά από <a href="https://example.com">κατασκευαστές</a> της Ευρώπης.</p>
<!-- /wp:paragraph -->

<!-- wp:list -->
<ul class="wp-block-list"><!-- wp:list-item -->
<li>Πλακάκια και φυσικά υλικά</li>
<!-- /wp:list-item -->

<!-- wp:list-item -->
<li>Είδη υγιεινής και μπαταρίες</li>
<!-- /wp:list-item --></ul>
<!-- /wp:list -->

<!-- wp:heading {"level":3} -->
<h3 class="wp-block-heading">Επικοινωνία</h3>
<!-- /wp:heading -->

<!-- wp:paragraph -->
<p>Για ραντεβού στο showroom, γράψτε μας από τη σελίδα επικοινωνίας.</p>
<!-- /wp:paragraph -->

<!-- wp:quote -->
<blockquote class="wp-block-quote"><!-- wp:paragraph -->
<p>Ξεκινήστε από το υλικό.</p>
<!-- /wp:paragraph --></blockquote>
<!-- /wp:quote -->
HTML;

$afd_english = <<<'HTML'
<!-- wp:paragraph -->
<p>This page was written in WordPress's editor, to see how a text stands inside the site's frame.</p>
<!-- /wp:paragraph -->

<!-- wp:heading -->
<h2 class="wp-block-heading">Our showrooms</h2>
<!-- /wp:heading -->

<!-- wp:paragraph -->
<p>Two showrooms, in Peristeri and in Kolonaki, with materials from European makers.</p>
<!-- /wp:paragraph -->

<!-- wp:list {"ordered":true} -->
<ol class="wp-block-list"><!-- wp:list-item -->
<li>Tiles and natural materials</li>
<!-- /wp:list-item -->

<!-- wp:list-item -->
<li>Sanitary ware and taps</li>
<!-- /wp:list-item --></ol>
<!-- /wp:list -->
HTML;

$afd_ids = array();
$afd_ids['greek'] = wp_insert_post(
	array(
		'post_type'    => 'page',
		'post_status'  => 'publish',
		'post_title'   => 'Σχετικά με εμάς',
		'post_name'    => 'sxetika',
		'post_excerpt' => 'Μια σελίδα του WordPress μέσα στο πλαίσιο του ιστότοπου.',
		'post_content' => $afd_greek,
	)
);
$afd_ids['en'] = wp_insert_post(
	array(
		'post_type'   => 'page',
		'post_status' => 'publish',
		'post_title'  => 'English',
		'post_name'   => 'en',
	)
);
$afd_ids['english'] = wp_insert_post(
	array(
		'post_type'    => 'page',
		'post_status'  => 'publish',
		'post_title'   => 'About us',
		'post_name'    => 'about-us',
		'post_parent'  => $afd_ids['en'],
		'post_content' => $afd_english,
	)
);
$afd_ids['post'] = wp_insert_post(
	array(
		'post_type'    => 'post',
		'post_status'  => 'publish',
		'post_title'   => 'Νέες συλλογές πλακιδίων',
		'post_name'    => 'nees-syllogies',
		'post_content' => "<!-- wp:paragraph -->\n<p>Ένα άρθρο του WordPress, με μία παράγραφο.</p>\n<!-- /wp:paragraph -->",
	)
);

$afd_theme = $afd['theme'] ?? 'link';
if ( 'zip' === $afd_theme ) {
	list( $afd_ok, $afd_text, $afd_error ) = afd_upload_theme( $afd['zip'], '' );
	if ( ! $afd_ok ) {
		fwrite( STDERR, "theme upload failed: $afd_error $afd_text\n" );
		exit( 1 );
	}
}
if ( 'none' !== $afd_theme ) {
	switch_theme( 'afoideli' );
}

// The upgrader's skin flushes output buffers (show_message()), so its HTML may precede this line: it is tagged.
echo "\nAFD-RESULT ", wp_json_encode(
	array(
		'theme'     => get_stylesheet(),
		'permalink' => get_option( 'permalink_structure' ),
		'pages'     => array_map( 'get_permalink', $afd_ids ),
	),
	JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE
), "\n";
