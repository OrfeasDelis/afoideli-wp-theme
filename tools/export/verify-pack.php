<?php
/**
 * Reads the pack as the theme does (b of tools/export/verify.mjs): requires each index, reads every record with
 * fseek/fread/gzinflate/json_decode, counts them, and checks that each record's pre and post name a fragment that
 * frags.idx.php holds and that decodes to a string. Prints one JSON object.
 *
 * Usage: php tools/export/verify-pack.php theme/afoideli/data
 */

// The pack's PHP files run only where WordPress (or a reader like this one) has defined ABSPATH.
define( 'ABSPATH', __DIR__ . '/' );

$dir      = rtrim( $argv[1] ?? '', '/' );
$started  = microtime( true );
$problems = array();
$records  = array();

$frag_index = require $dir . '/frags.idx.php';
$frag_file  = fopen( $dir . '/frags.pack', 'rb' );
$frag_count = 0;
foreach ( $frag_index as $id => $where ) {
	fseek( $frag_file, $where[0] );
	$json = gzinflate( fread( $frag_file, $where[1] ) );
	$html = false === $json ? null : json_decode( $json );
	if ( ! is_string( $html ) ) {
		$problems[] = "fragment $id does not decode to a string";
	}
	++$frag_count;
}
fclose( $frag_file );

$manifest = json_decode( file_get_contents( $dir . '/manifest.json' ), true );
foreach ( $manifest['langs'] as $lang ) {
	$index = require $dir . "/pages-$lang.idx.php";
	$file  = fopen( $dir . "/pages-$lang.pack", 'rb' );
	$count = 0;
	foreach ( $index as $key => $where ) {
		fseek( $file, $where[0] );
		$data = fread( $file, $where[1] );
		if ( strlen( $data ) !== $where[1] ) {
			$problems[] = "$lang $key: short read";
			continue;
		}
		$json   = gzinflate( $data );
		$record = false === $json ? null : json_decode( $json, true );
		if ( ! is_array( $record ) ) {
			$problems[] = "$lang $key: not a JSON object";
			continue;
		}
		if ( ( $record['key'] ?? null ) !== (string) $key || ( $record['lang'] ?? null ) !== $lang ) {
			$problems[] = "$lang $key: the record names " . ( $record['lang'] ?? '?' ) . ' ' . ( $record['key'] ?? '?' );
		}
		foreach ( array( 'pre', 'post' ) as $part ) {
			if ( ! isset( $frag_index[ $record[ $part ] ?? '' ] ) ) {
				$problems[] = "$lang $key: $part names no fragment (" . ( $record[ $part ] ?? 'none' ) . ')';
			}
		}
		foreach ( array( 'status', 'head', 'css', 'main', 'islands' ) as $field ) {
			if ( ! array_key_exists( $field, $record ) ) {
				$problems[] = "$lang $key: no $field";
			}
		}
		++$count;
	}
	fclose( $file );
	foreach ( array( '/', '/__frame', '/__not-found' ) as $special ) {
		if ( ! isset( $index[ $special ] ) ) {
			$problems[] = "$lang: no $special";
		}
	}
	$records[ $lang ] = $count;
}

echo json_encode(
	array(
		'php'      => PHP_VERSION,
		'records'  => $records,
		'frags'    => $frag_count,
		'ms'       => (int) round( ( microtime( true ) - $started ) * 1000 ),
		'problems' => $problems,
	),
	JSON_UNESCAPED_SLASHES
);
