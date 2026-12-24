import unittest
from urllib.parse import urlsplit
import jobs

class Checks(unittest.TestCase):
    def test_sources(self):
        sites=list(jobs.sources())
        self.assertGreater(len(set(urlsplit(s['url']).hostname for s in sites)),100)
        self.assertEqual(len(set(x['org'] for x in sites)),len(sites))

    def test_limits(self):
        d=jobs.details('Upper age limit: 28 years as on 31.03.2027. Apply by 24 December 2027. GATE optional','Lab')
        self.assertEqual((d['end'],d['limit'],d['cutoff'],d['gate']),('2027-12-24',28,'2027-03-31','No GATE'))
        self.assertEqual(jobs.details('Electronics','Lab')['gate'],'Unknown')
        self.assertEqual(jobs.details('through GATE 2027','Lab')['gate'],'GATE route')

    def test_row(self):
        src=dict(org='WBPSC',group='West Bengal',url='https://psc.wb.gov.in/')
        def scan(label):
            doc='<table><tr><td>'+label+'</td><td><a href="/ad.pdf">Apply</a></td></tr></table>'
            return jobs.scan(src,lambda u:(doc.encode(),u))
        self.assertEqual(scan('Lecturer in Electronics, Government Polytechnic')[0]['url'],'https://psc.wb.gov.in/ad.pdf')
        self.assertFalse(scan('Lecturer in Electronics, last date 1 Jan 2019'))
        self.assertFalse(scan('Result for lecturer in Electronics'))
        self.assertFalse(jobs.candidate(src,'Research Scientist','', 'javascript:test'))

if __name__=='__main__':unittest.main()
