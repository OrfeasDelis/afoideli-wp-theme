=== Afoi Deli Floor + Bath ===
Contributors: afoideli
Requires at least: 6.4
Tested up to: 7.2
Requires PHP: 8.0
Stable tag: 0.3.0
License: GPLv2 or later
License URI: https://www.gnu.org/licenses/gpl-2.0.html

The Afoi Deli website served from WordPress: the site's pages come ready-made from its own build, and WordPress's own pages and posts are shown in the site's frame.

== Description ==

Every page of the Afoi Deli website (its Node build) is exported, in Greek and in English, into the theme's data folder: the pack. The theme answers each address of the site from the pack, with the site's own markup, stylesheets and fonts, and adds what WordPress needs around it: routing, head tags, and the frame for WordPress's own pages.

* Greek pages are at the root, English pages under /en/, at the same addresses as on the Node site (with a trailing slash when the permalink setting ends in one, as WordPress's default does).
* WordPress's own pages, posts and archives are printed between the site's header and footer, with their title set as the site sets a page of text.
* An address WordPress cannot find shows the site's Not found page, with status 404.
* WordPress's search (?s=) goes to the site's search page.
* While the site is in review, its pages ask search engines not to index them.

The theme writes nothing to the database on its own: no options, no rewrite rules. The enquiry form keeps short-lived counters in transients (each gone within a day), and the "Enquiries go to" field is stored only when you save it. Switching to another theme returns the site as it was.

On disk the enquiry form keeps one empty file, which lets it take one enquiry at a time: wp-content/uploads/afoideli-enquiry-<letters and digits>/lock (in the folder WP_TEMP_DIR names instead, when wp-config.php sets it). It holds nothing, only WordPress's own user can open it (a permissions reset to 755/644 is put back to 700/600 at the next enquiry), and the folder can be deleted when the theme is no longer in use.

= Enquiries =

The site's enquiry forms send each enquiry as one email, in Greek, through WordPress's own mail (wp_mail()); nothing is kept on the site. Where enquiries go:

1. Settings, General, "Enquiries go to": one to five email addresses, separated by commas.
2. Or, in wp-config.php, which takes the place of the field: define( 'AFOIDELI_ENQUIRY_TO', 'name@example.gr' );
3. With neither, the Administration Email Address under Settings, General.

The email comes from WordPress's own sending address with the name «Ιστότοπος Αφοί Δελή Ε.Ε.»; replying answers the visitor. Many hosts deliver WordPress's mail only through an SMTP plugin, which also sets the sending address: send yourself an enquiry from the site's Contact page once it is set up. If the address in use is not valid, the forms tell visitors that nothing was sent and give them the showrooms' phones, and wp-admin says so on the dashboard. Behind a proxy or a CDN, every visitor reaches WordPress from the proxy's address and the forms' limits would count them as one: a developer gives the visitor's address with the filter afoideli_enquiry_client_address.

* The forms' short-lived counters are cleared by WordPress's scheduled tasks (WP-Cron). Keep them running: if DISABLE_WP_CRON is set in wp-config.php, the host must run wp-cron.php on a schedule instead.
* Many SMTP plugins keep an email log, a copy of every message sent. Turn it off for the site to keep nothing of an enquiry.

= Menus =

Two menu locations are registered, "Header" and "Footer", so that menus can be assigned to them, but this version does not draw them: the site's menu comes from the pack, as the Node site builds it.

= What is not shown =

Comments are not shown on posts. The custom logo can be set in the Customizer but is not drawn: the site's logo comes from the pack.

== Installation ==

1. In wp-admin: Appearance, Themes, Add New Theme, Upload Theme, choose afoideli.zip, Install Now.
2. Activate it. No setting needs changing; the permalink setting is read as it is.
3. To update: upload the new zip the same way and choose "Replace active with uploaded". If the site uses a page cache, clear it afterwards.

The zip must reach the server whole: if the upload stops at the server's limit (upload_max_filesize, post_max_size), raise the limit or upload the folder afoideli/ to wp-content/themes/ by other means.

If the data folder is missing or incomplete, visitors see a short notice in place of the site and administrators see the reason at the top of every wp-admin screen. wp-admin keeps working.

== Frequently Asked Questions ==

= Do I need pretty permalinks? =

No setting needs changing: the theme recognises the site's addresses itself, before WordPress's own rewrite rules. With "Plain" permalinks the addresses lose their trailing slash, and the server must still send every address to WordPress's index.php (nginx's usual try_files does; Apache does only with WordPress's .htaccess rules, which it writes when pretty permalinks are chosen).

== Changelog ==

= 0.3.0 =
* The pages' behaviour in plain JavaScript: the listings' filters and sort; the product sheet's finishes, option pickers, picture stage and gallery; the collection pages' section links, tabs, colours band, photograph rows and technical table; the two configurators; the grounds isolated pictures take once loaded.
* The enquiry form: its checks in the browser, and sending through WordPress's own mail (see Enquiries above).

= 0.2.0 =
* The frame's behaviour in plain JavaScript: the menu on wide screens and phones, the search field with live results, the search results page, the saved list, the toast, the breadcrumb, Home's opener and line of brands.

= 0.1.0 =
* First version: pages from the pack in Greek and English, WordPress's pages, posts and Not found page in the site's frame.

== Copyright ==

Afoi Deli Floor + Bath, Copyright Afoi Deli.
The site's typeface, Manrope, is licensed under the SIL Open Font License 1.1.
