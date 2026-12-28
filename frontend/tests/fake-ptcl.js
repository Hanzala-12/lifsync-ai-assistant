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
  if (url.includes('sngpl.com.pk')) return sngpl(url, form, svg);
  if (!form) return { status: 200, text: search };
  if (form['ctl00$a$t3'] !== 'AB12CD' || form['ctl00$a$t1'] !== '0511234567' || form['ctl00$a$t2'] !== '100000000001' || form['__VIEWSTATE'] !== 'vs' || form['ctl00$a$btn'] !== 'Search') return { status: 200, text: search };
  return { status: 200, text: `<html><body><a>Print Bill</a><div>Pakistan Telecommunication Company Limited</div><div>TEST PERSON</div>
   <table><tr><th>Account ID/ESN</th><th>Billing Month</th><th>Amount Due</th><th>Due Date</th><th>Amount After Due Date</th></tr>
   <tr><td>100000000001</td><td>Dec-2026</td><td>Rs. 3,210.00</td><td>19-01-2027</td><td>Rs. 3,400.00</td></tr></table>
   <div>Invoice #</div><div>900000000000001</div><div>Issue Date:</div><div>01-01-2027</div></body></html>` };
};

// Stands in for SNGPL's gas bill page: the form, its three short answers, and a bill with a script and a picture.
function sngpl(url, form, svg) {
  if (url.includes('captcha-image')) return { status: 200, text: svg };
  if (/\.(png|jpg|css)/.test(url)) return { status: 200, text: url.includes('.css') ? '.box { border: 2px solid #0a7; background: url(images/paper.png) }' : svg };
  if (!form) return { status: 200, text: `<html><body><form name="f" action="javascript:void(0)"><input type="hidden" name="as_fid" value="tok"/><input type="text" name="consumer"/><img src="captcha-image.jpg"/><input type="text" name="txtCaptcha"/></form></body></html>` };
  if (!url.endsWith('/viewbill') || form.proc !== 'viewbill' || form.contype !== 'NewCon' || Object.keys(form).sort().join() !== 'consumer,contype,proc,txtCaptcha') return { status: 500, text: 'bad form' };
  if (form.txtCaptcha !== 'aB12cD') return { status: 200, text: 'Invalid Captcha' };
  if (form.consumer !== '11111111111') return { status: 200, text: 'Incorrect Consumer Number' };
  return { status: 200, text: `<html><head><title>SNGPL - Web Bill</title><link rel="stylesheet" href="css/paper.css"/><script>window.top.__ran = true;</script></head>
   <body style="width:900px;margin:0;background:#fff;color:#000;font-family:sans-serif" onload="window.top.__ran = true"><img src="images/logo.png" width="200"/><img src="https://elsewhere.example/track.png"/>
   <div class="box">Name: TEST PERSON</div><div>Account ID 11111111111</div><div>Payable within Due Date (Rs) 980</div><div>Dec 2026</div><div>Payable After Due Date (Rs) 1,090</div>
   <div>Issue Date: 28-12-2026</div><table><tr><td>Nov 2026</td><td>0.184</td><td>1,007.59</td><td>2,070</td></tr></table>
   <div style="height:700px">Gas bill</div><table><tr><td>11111111111</td><td>Dec 2026</td><td>980</td><td>11-01-2027</td><td>1,090</td></tr></table></body></html>` };
}
