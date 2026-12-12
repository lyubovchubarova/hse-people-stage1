"""Remove document creation/modification timestamps without inserting other dates."""
from pathlib import Path
import sys
from pypdf import PdfReader,PdfWriter
from pypdf.generic import DecodedStreamObject,NameObject
from lxml import etree
src,dst=map(Path,sys.argv[1:3])
r=PdfReader(src);w=PdfWriter(clone_from=r)
info=w._info.get_object()
for key in ['/CreationDate','/ModDate']:info.pop(key,None)
if '/Metadata' in w.root_object:
 old=w.root_object['/Metadata'];root=etree.fromstring(old.get_data())
 for el in list(root.iter()):
  if etree.QName(el).localname.lower().endswith('date') and el.getparent() is not None:el.getparent().remove(el)
  else:
   for key in list(el.attrib):
    if etree.QName(key).localname.lower().endswith('date'):del el.attrib[key]
 new=DecodedStreamObject();new.set_data(etree.tostring(root,encoding='utf-8',xml_declaration=True))
 new[NameObject('/Type')]=NameObject('/Metadata');new[NameObject('/Subtype')]=NameObject('/XML')
 w.root_object[NameObject('/Metadata')]=w._add_object(new)
with dst.open('wb') as f:w.write(f)
a=PdfReader(dst)
assert '/CreationDate' not in a.metadata and '/ModDate' not in a.metadata
assert len(a.pages)==len(r.pages)
assert all(x.get_contents().get_data()==y.get_contents().get_data() for x,y in zip(a.pages,r.pages))
assert [p.extract_text() for p in a.pages]==[p.extract_text() for p in r.pages]
print('PDF timestamps removed; page content preserved.')
