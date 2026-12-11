<?php
/**
 * Router script for PHP's built-in server (tools/wp): an existing file is served as it is (PHP files run), every
 * other address goes to WordPress's index.php, as a server's rewrite rules would send it. For a WordPress in a
 * sub-folder (AFD_WP_SUBPATH, e.g. "/sub"), addresses under it go to that folder's index.php.
 *
 * @package afoideli
 */

$afd_root = rtrim( $_SERVER['DOCUMENT_ROOT'], '/' );
$afd_sub  = rtrim( (string) getenv( 'AFD_WP_SUBPATH' ), '/' );
$afd_path = rawurldecode( (string) parse_url( $_SERVER['REQUEST_URI'], PHP_URL_PATH ) );

if ( ! str_contains( $afd_path, '..' ) && '/' !== $afd_path ) {
	$afd_file = $afd_root . $afd_path;
	if ( is_file( $afd_file ) ) {
		return false;
	}
	if ( is_dir( $afd_file ) && is_file( rtrim( $afd_file, '/' ) . '/index.php' ) && str_ends_with( $afd_path, '/' ) ) {
		return false;
	}
}

$afd_index = ( '' !== $afd_sub && str_starts_with( $afd_path . '/', $afd_sub . '/' ) ) ? $afd_sub . '/index.php' : '/index.php';
if ( ! is_file( $afd_root . $afd_index ) ) {
	http_response_code( 404 );
	echo 'Not found';
	return true;
}
$_SERVER['SCRIPT_NAME']     = $afd_index;
$_SERVER['PHP_SELF']        = $afd_index;
$_SERVER['SCRIPT_FILENAME'] = $afd_root . $afd_index;
chdir( dirname( $afd_root . $afd_index ) );
require $afd_root . $afd_index;
