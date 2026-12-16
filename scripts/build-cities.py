"""Build the offline city index from a local GeoNames cities15000.zip."""
import csv
import io
import json
from pathlib import Path
import re
import sys
import zipfile

aliases = {
    'Lisbon': ['Lisboa', '里斯本'], 'Porto': ['波尔图', 'Oporto'], 'Munich': ['München'],
    'Rome': ['Roma'], 'Florence': ['Firenze'], 'Vienna': ['Wien'], 'Milan': ['Milano'],
    'Venice': ['Venezia'], 'Cologne': ['Köln'], 'Naples': ['Napoli'], 'Seville': ['Sevilla'],
    'New York City': ['New York', 'NYC'], 'Brussels': ['Bruxelles', 'Brussel'],
    'Prague': ['Praha'], 'Copenhagen': ['København'], 'Athens': ['Αθήνα'],
}
rows = []
with zipfile.ZipFile(sys.argv[1]) as z, z.open('cities15000.txt') as f:
    for row in csv.reader(io.TextIOWrapper(f, encoding='utf8'), delimiter='\t', quoting=csv.QUOTE_NONE):
        name, ascii_name, other, lat, lng = row[1:6]
        names = [name, ascii_name]
        if int(row[14]) >= 100000 or row[8] == 'PT' or row[7] == 'PPLC':
            names += [s for s in aliases.get(ascii_name, []) if s in other.split(',') or s == '波尔图']
        names += [s for s in other.split(',') if re.fullmatch('[一-鿿]{2,12}', s)]
        rows.append((int(row[14]), [row[8],round(float(lat),3),round(float(lng),3),*dict.fromkeys(names)]))
out = Path(__file__).resolve().parents[1] / 'web' / 'cities.js'
with out.open('w', encoding='utf8') as f:
    f.write('// GeoNames cities15000, CC BY 4.0. Selected names, sorted by population, rounded coordinates.\n')
    f.write('// https://download.geonames.org/export/dump/  https://creativecommons.org/licenses/by/4.0/\n')
    f.write('window.pocketCities=[\n')
    for _, record in sorted(rows,reverse=True):
        f.write(json.dumps(record,ensure_ascii=False,separators=(',',':'))+',\n')
    f.write(']\n')
