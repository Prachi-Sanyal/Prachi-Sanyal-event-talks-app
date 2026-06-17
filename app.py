import re
import time
import urllib.request
import xml.etree.ElementTree as ET
import html as html_lib
from flask import Flask, jsonify, render_template, request

app = Flask(__name__)

# Cache configuration
CACHE_EXPIRY = 600  # 10 minutes
_cache = {
    "data": None,
    "last_fetched": 0
}

FEED_URL = "https://docs.cloud.google.com/feeds/bigquery-release-notes.xml"

def strip_tags(html_str):
    """
    Strips HTML tags and normalizes whitespace to get clean plain text.
    """
    if not html_str:
        return ""
    # Strip HTML tags
    text = re.sub(r'<[^>]+>', ' ', html_str)
    # Replace multiple spaces/newlines with a single space
    text = re.sub(r'\s+', ' ', text)
    # Unescape HTML entities (e.g., &amp;, &quot;)
    return html_lib.unescape(text.strip())

def parse_release_notes(xml_data):
    """
    Parses the BigQuery release notes XML Atom feed and splits each entry 
    into individual updates based on the <h3> category headings.
    """
    root = ET.fromstring(xml_data)
    # Define Atom namespace
    ns = {'atom': 'http://www.w3.org/2005/Atom'}
    
    updates = []
    
    # Process each <entry> (representing a date)
    for entry in root.findall('atom:entry', ns):
        date_str = entry.find('atom:title', ns).text
        updated_str = entry.find('atom:updated', ns).text
        content_elm = entry.find('atom:content', ns)
        
        # Link in atom entry usually has href attribute
        link_elm = entry.find('atom:link', ns)
        entry_url = link_elm.attrib.get('href') if link_elm is not None else ""
        
        if content_elm is None or content_elm.text is None:
            continue
            
        content_html = content_elm.text
        
        # Split the HTML content by <h3> category headings
        # Example format: <h3>Feature</h3><p>...</p><h3>Issue</h3><p>...</p>
        parts = re.split(r'(<h3[^>]*>.*?</h3>)', content_html)
        
        if len(parts) == 1:
            # If no <h3> tag is found, treat the entire body as a single general update
            updates.append({
                'id': f"{date_str.replace(' ', '_')}_0",
                'date': date_str,
                'raw_date': updated_str,
                'category': 'General',
                'content': content_html.strip(),
                'text_content': strip_tags(content_html),
                'url': entry_url
            })
            continue

        # If there's content before the first <h3> (should be empty or minimal)
        preamble = parts[0].strip()
        if preamble:
            updates.append({
                'id': f"{date_str.replace(' ', '_')}_pre",
                'date': date_str,
                'raw_date': updated_str,
                'category': 'General',
                'content': preamble,
                'text_content': strip_tags(preamble),
                'url': entry_url
            })

        # Process matching pairs of <h3> headers and body contents
        update_idx = 1
        for i in range(1, len(parts), 2):
            h3_tag = parts[i]
            # Extract the text inside the <h3> tag (the category)
            cat_match = re.search(r'<h3[^>]*>(.*?)</h3>', h3_tag)
            category = cat_match.group(1).strip() if cat_match else 'General'
            
            # The body content follows the header tag
            body = parts[i+1] if i+1 < len(parts) else ""
            
            updates.append({
                'id': f"{date_str.replace(' ', '_')}_{update_idx}",
                'date': date_str,
                'raw_date': updated_str,
                'category': category,
                'content': body.strip(),
                'text_content': strip_tags(body),
                'url': entry_url
            })
            update_idx += 1
            
    return updates

def get_feed_data(force=False):
    """
    Fetches feed data from Cloud Feed URL. Uses cache unless forced or expired.
    """
    now = time.time()
    if not force and _cache["data"] is not None and (now - _cache["last_fetched"] < CACHE_EXPIRY):
        return _cache["data"], False

    try:
        req = urllib.request.Request(
            FEED_URL, 
            headers={'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'}
        )
        with urllib.request.urlopen(req) as response:
            xml_data = response.read()
            
        parsed_updates = parse_release_notes(xml_data)
        _cache["data"] = parsed_updates
        _cache["last_fetched"] = now
        return parsed_updates, True
    except Exception as e:
        print(f"Error fetching feed: {e}")
        # If fetch fails but we have cached data, return that as fallback
        if _cache["data"] is not None:
            return _cache["data"], False
        raise e

@app.route('/')
def index():
    return render_template('index.html')

@app.route('/api/releases')
def api_releases():
    force_refresh = request.args.get('refresh', 'false').lower() == 'true'
    try:
        releases, refetched = get_feed_data(force=force_refresh)
        return jsonify({
            'success': True,
            'refetched': refetched,
            'count': len(releases),
            'last_updated': time.strftime('%Y-%m-%d %H:%M:%S', time.localtime(_cache["last_fetched"])),
            'data': releases
        })
    except Exception as e:
        return jsonify({
            'success': False,
            'error': str(e)
        }), 500

if __name__ == '__main__':
    app.run(debug=True, host='127.0.0.1', port=5000)
