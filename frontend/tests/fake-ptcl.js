// Stands in for PTCL's bill page. Every name and number here is made up.
window.__ptcl = [];
window.__fakeSite = (url, form) => {
  window.__ptcl.push({ url, form });
  if (url.includes('data:')) return { status: 200, text: url.slice(url.indexOf('data:')) };
  const svg = 'data:image/svg+xml;base64,' + btoa('<svg xmlns="http://www.w3.org/2000/svg" width="200" height="60"><text x="30" y="42" font-size="34">AB12CD</text></svg>');
  const search = `<html><body><form method="post" action="./PTCLSearchInvoice.aspx">
   <input type="hidden" name="__VIEWSTATE" value="vs"/><input type="hidden" name="__EVENTVALIDATION" value="ev"/>
   <input type="text" name="ctl00$txtSearch" value="" placeholder="Search Site"/><input type="submit" name="ctl00$btnSiteSearch" value="Go"/>
   <h2>PTCL Subscriber Information</h2>
   <table><tr><td>Enter Phone No: (With Area Code)</td><td><input type="text" name="ctl00$a$t1"/></td></tr>
   <tr><td>Enter Account ID:</td><td><input type="text" name="ctl00$a$t2"/></td></tr>
   <tr><td colspan="2"><img src="${svg}"/></td></tr><tr><td></td><td><input type="text" name="ctl00$a$t3"/></td></tr></table>
   <input type="submit" name="ctl00$a$btn" value="Search"/></form></body></html>`;
  if (!form) return { status: 200, text: search };
  if (form['ctl00$a$t3'] !== 'AB12CD' || form['ctl00$a$t1'] !== '0511234567' || form['ctl00$a$t2'] !== '100000000001' || form['__VIEWSTATE'] !== 'vs' || form['ctl00$a$btn'] !== 'Search') return { status: 200, text: search };
  return { status: 200, text: `<html><body><a>Print Bill</a><div>Pakistan Telecommunication Company Limited</div><div>TEST PERSON</div>
   <table><tr><th>Account ID/ESN</th><th>Billing Month</th><th>Amount Due</th><th>Due Date</th><th>Amount After Due Date</th></tr>
   <tr><td>100000000001</td><td>Dec-2026</td><td>Rs. 3,210.00</td><td>19-01-2027</td><td>Rs. 3,400.00</td></tr></table>
   <div>Invoice #</div><div>900000000000001</div><div>Issue Date:</div><div>01-01-2027</div></body></html>` };
};
