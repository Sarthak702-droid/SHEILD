"""Local dashboard/documents only. Private runtime data and product source are never served."""
from functools import partial
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
class PlanningHandler(SimpleHTTPRequestHandler):
 def send_head(self):
  if self.headers.get('Host') not in ['127.0.0.1:4173','localhost:4173']:
   self.send_error(403);return None
  file=Path(self.translate_path(self.path)).resolve()
  try:relative=file.relative_to(ROOT)
  except ValueError:self.send_error(404);return None
  allowed=relative.parts and relative.parts[0] in ['planning','docs']
  allowed=allowed or (file.parent==ROOT and file.suffix=='.pdf')
  if not allowed:self.send_error(404);return None
  return super().send_head()
if __name__=='__main__':ThreadingHTTPServer(('127.0.0.1',4173),partial(PlanningHandler,directory=str(ROOT))).serve_forever()
