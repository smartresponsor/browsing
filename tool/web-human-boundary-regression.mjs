import assert from "node:assert/strict";
import fs from "node:fs";

import { classifyChallengeText, classifyHumanBoundary, humanBoundaryErrorCode, isSafeGoogleSsoTrigger, canInspectCaptchaServiceError } from "../playwright-worker/src/human-boundary.js";

for (const [type, expected] of Object.entries({
  consent_required: 'WEB_COOKIE_ACTION_REQUIRED',
  captcha: 'WEB_CAPTCHA_ACTION_REQUIRED',
  captcha_service_unavailable: 'WEB_CAPTCHA_ACTION_REQUIRED',
  login_required: 'WEB_AUTH_ACTION_REQUIRED',
  security_challenge: 'WEB_AUTH_ACTION_REQUIRED',
  two_factor: 'WEB_MFA_ACTION_REQUIRED',
  unexpected_modal: 'WEB_HUMAN_ACTION_REQUIRED',
  unsupported_control: 'WEB_HUMAN_ACTION_REQUIRED',
  constructor: 'WEB_HUMAN_ACTION_REQUIRED',
})) assert.equal(humanBoundaryErrorCode({type}), expected, type);
assert.equal(humanBoundaryErrorCode(null), 'WEB_HUMAN_ACTION_REQUIRED');
assert.equal(humanBoundaryErrorCode(undefined), 'WEB_HUMAN_ACTION_REQUIRED');
assert.equal(humanBoundaryErrorCode({type:'__proto__'}), 'WEB_HUMAN_ACTION_REQUIRED');
assert.equal(humanBoundaryErrorCode(classifyHumanBoundary({consentText:'Accept all cookies or reject.'})), 'WEB_COOKIE_ACTION_REQUIRED');
assert.equal(humanBoundaryErrorCode(classifyHumanBoundary({text:'Please verify you are human.'})), 'WEB_CAPTCHA_ACTION_REQUIRED');

assert.equal(classifyChallengeText("Welcome to the application"), null);
assert.equal(classifyChallengeText("Please verify you are human to continue")?.type, "captcha");

// The real Nellis Won page contained this exact reCAPTCHA loader error as
// ordinary footer text, but no visible challenge widget.
const loaderFailure = "Could not connect to the reCAPTCHA service. Please check your internet connection and reload to get a reCAPTCHA challenge.";
assert.equal(classifyChallengeText("My Auctions - Won\\n" + loaderFailure)?.type, "captcha_service_unavailable");
assert.equal(classifyHumanBoundary({ text: loaderFailure })?.type, "captcha_service_unavailable");
for (const prompt of ["Verify you are human", "Please solve this CAPTCHA", "I'm not a robot"]) {
  assert.equal(classifyChallengeText(loaderFailure + " " + prompt)?.type, "captcha", prompt);
}
assert.equal(classifyChallengeText(loaderFailure + " Enter your two-factor authentication code.")?.type, "two_factor");
assert.equal(classifyHumanBoundary({text:loaderFailure,consentText:"Cookie privacy preferences. Accept all or reject."})?.type,"consent_required");
assert.equal(classifyHumanBoundary({text:loaderFailure,alertDialogText:"You must confirm this action."})?.type,"unexpected_modal");
assert.equal(classifyHumanBoundary({text:loaderFailure,url:"https://example.test/login",hasPasswordField:true})?.type,"login_required");
const unavailable = classifyChallengeText(loaderFailure);
assert.equal(canInspectCaptchaServiceError({boundary:unavailable,readOnlyDomCapture:true,hasVisibleChallengeWidget:false}),true);
assert.equal(canInspectCaptchaServiceError({boundary:unavailable,readOnlyDomCapture:true,hasVisibleChallengeWidget:true}),false);
assert.equal(canInspectCaptchaServiceError({boundary:unavailable,readOnlyDomCapture:false,hasVisibleChallengeWidget:false}),false);
assert.equal(canInspectCaptchaServiceError({boundary:classifyChallengeText("Verify you are human"),readOnlyDomCapture:true,hasVisibleChallengeWidget:false}),false);
assert.equal(classifyChallengeText("Enter your two-factor authentication code")?.type, "two_factor");
assert.equal(classifyChallengeText("The system will create your account after you submit your application. Use a password. Use a one-time code."), null);
assert.equal(classifyChallengeText("Security check: unusual activity detected")?.type, "security_challenge");
// A normal Google Careers application can include security/help/legal information.
// Such text must not be mistaken for a blocking identity challenge.
assert.equal(classifyHumanBoundary({ text: "Your information — Google Careers\\nApplication details\\nRead our security check guidance before applying.\\nSee the privacy policy." }), null);
assert.equal(classifyHumanBoundary({ text: "Your information — Google Careers\\nApplication details\\nLearn about unusual activity and account security in Help." }), null);
assert.equal(classifyHumanBoundary({ text: "Security challenge: Verify your identity to continue." })?.type, "security_challenge");
assert.equal(classifyChallengeText("Explore Security and Asset Protection careers"), null);
assert.equal(classifyChallengeText("Assistance programs for life’s challenges"), null);

assert.equal(
  classifyHumanBoundary({
    text: "Application",
    consentText: "Cookie privacy preferences. Accept all or manage preferences.",
  })?.type,
  "consent_required",
);
assert.equal(
  classifyHumanBoundary({
    text: "I consent to the background check and agree this information is correct.",
    consentText: "",
  }),
  null,
);

assert.equal(classifyHumanBoundary({ text: "Sign in with your password", url: "https://example.test/login", hasPasswordField: true })?.type, "login_required");
assert.equal(classifyHumanBoundary({ text: "Sign in", url: "https://example.test/login", hasPasswordField: false }), null);
assert.equal(
  classifyHumanBoundary({
    text: "Login | Walmart",
    url: "https://identity.walmart.com/account/login?client_id=test",
    hasPasswordField: false,
    hasCredentialIdentifierField: true,
  })?.type,
  "login_required",
);
assert.equal(
  classifyHumanBoundary({
    text: "Contact profile",
    url: "https://example.test/profile",
    hasPasswordField: false,
    hasCredentialIdentifierField: true,
  }),
  null,
);
assert.equal(classifyHumanBoundary({ text: "Profile password policy", url: "https://example.test/profile", hasPasswordField: false }), null);

assert.equal(
  classifyHumanBoundary({ text: "Application", alertDialogText: "Are you sure you want to continue?" })?.type,
  "unexpected_modal",
);
assert.equal(
  classifyHumanBoundary({ text: "Application", unsupportedControl: { semanticType: "unsupported", role: "slider" } })?.type,
  "unsupported_control",
);

for (const text of ["Continue with Google", "Sign in with Google", "Log in using Google", "Create account with Google"]) {
  assert.equal(isSafeGoogleSsoTrigger({ text }), true, text);
}
for (const input of [
  { text: "Continue" }, { text: "Google" }, { text: "Submit with Google" },
  { text: "Continue with Microsoft" }, { text: "Continue with Google", selector: ".button" },
  { text: "Continue with Google", nth: 1 }, { text: "Continue with Google and submit" }
]) assert.equal(isSafeGoogleSsoTrigger(input), false, JSON.stringify(input));

// Login UI may be inspected, but the original boundary must still be recognized.
assert.equal(classifyHumanBoundary({ text: "Sign in with your password", url: "https://example.test/login", hasPasswordField: true })?.type, "login_required");
assert.equal(classifyHumanBoundary({ text: "Enter verification code", url: "https://example.test/login" })?.type, "two_factor");

const workerSource = fs.readFileSync(new URL("../playwright-worker/src/worker.js", import.meta.url), "utf8");
for (const token of [
  "'WEB_HUMAN_ACTION_REQUIRED'",
  "requestedAction: boundary.requestedAction",
  "hasPasswordField: Array.from(document.querySelectorAll('input[type=\"password\"]')).some(element => {",
  "hasCredentialIdentifierField: Boolean(document.querySelector([",
  "consentText,",
  "alertDialogText,",
  "classifyHumanBoundary({",
  "assertSafeMutableField(field",
  "type: boundary?.type || 'unsupported_control'",
  "[role=\"slider\"]",
  "[role=\"spinbutton\"]",
  "resumeCondition:",
  "sendWebError(res, error, 'WEB_PAGE_CAPTURE_FAILED')",
  "sendWebError(res, error, 'WEB_INSPECT_FAILED')",
  "sendWebError(res, error, 'WEB_FORM_EXTRACT_FAILED')",
  "sendWebError(res, error, 'WEB_CLICK_FAILED', correlation)",
  "sendWebError(res, error, 'WEB_REVIEW_CAPTURE_FAILED')",
  "sendWebError(res, error, 'WEB_OPEN_FAILED')",
  "sendWebError(res, error, 'WEB_OPEN_JOB_FAILED')",
  "allowLoginInspection: true",
  "allowCaptchaServiceErrorInspection: captureView === 'dom' && req.body?.screenshot !== true",
  "allowConsentInspection: captureView === 'dom' && req.body?.screenshot !== true",
  "allowConsentInspection && boundary.type === 'consent_required'",
  "await ensureNotChallenge(target, { allowLoginInspection, allowCaptchaServiceErrorInspection, allowConsentInspection });",
  "readOnlyDomCapture: allowCaptchaServiceErrorInspection",
  "boundary?.type === 'captcha_service_unavailable' && snapshot.hasVisibleChallengeWidget",
  "hasVisibleChallengeWidget: snapshot.hasVisibleChallengeWidget",
  "canInspectCaptchaServiceError({",
  "const nonBlockingLoaderWarning = boundary?.type === 'captcha_service_unavailable' && !snapshot.hasVisibleChallengeWidget;",
  "!safeReadOnlyServiceInspection && !nonBlockingLoaderWarning",
  "allowLoginInspection: googleSso",
  "semanticType === 'password'",
  "isSafeGoogleSsoTrigger({ text, selector, nth })",
]) {
  assert.equal(workerSource.includes(token), true, `Human-boundary propagation invariant missing: ${token}`);
}

// Run exact worker boundary code with a controlled DOM snapshot, no browser.
const {runInNewContext}=await import("node:vm");
const start=workerSource.indexOf("async function ensureNotChallenge(");
const end=workerSource.indexOf("async function ensurePage(",start);
assert.ok(start>=0 && end>start);
const context={classifyHumanBoundary,humanBoundaryErrorCode,canInspectCaptchaServiceError,getPageTargetId:async target=>target.id(),
 revisionError:(status,message,evidence)=>Object.assign(new Error(message),{webStatus:status,evidence})};
runInNewContext(workerSource.slice(start,end)+"\nthis.check=ensureNotChallenge;",context);
const snap=(text,visible=false,interactive=false)=>({title:"Fixture",text,hasVisibleChallengeWidget:visible,hasInteractiveChallengeWidget:interactive});
const target=snapshot=>({id:()=>"A".repeat(32),isClosed:()=>false,url:()=>"https://example.invalid/",evaluate:async()=>snapshot});
for(const snapshot of [snap("Please verify you are human"),snap("",true,true)]){
 await assert.rejects(context.check(target(snapshot)),e=>{
  assert.equal(e.webStatus,"WEB_CAPTCHA_ACTION_REQUIRED");
  assert.equal(e.evidence.boundary.source,"playwright-visible-dom");
  assert.equal(e.evidence.targetId,"A".repeat(32));assert.equal(e.evidence.boundary.targetId,e.evidence.targetId);
  assert.equal(e.evidence.boundary.interactiveChallengeWidget,snapshot.hasInteractiveChallengeWidget);
  assert.ok(Number.isFinite(Date.parse(e.evidence.boundary.observedAt)));return true;
 });
}
await context.check(target(snap("Ordinary page",true,false)));
await assert.rejects(context.check(target(snap(loaderFailure,true,false))),e=>e.webStatus==="WEB_CAPTCHA_ACTION_REQUIRED");
console.log("Web human-boundary regression passed (evidence and fail-closed worker fixture).");

for(const mode of ["fallback","changed","closed","url"]){
 let reads=0,urls=0;
 const t=target(snap("Please verify you are human",true,true));
 if(mode==="fallback")t.id=()=>"fallback:unverified";
 if(mode==="changed")t.id=()=>++reads===1?"A".repeat(32):"B".repeat(32);
 if(mode==="closed")t.isClosed=()=>true;
 if(mode==="url")t.url=()=>++urls>2?"https://example.invalid/other":"https://example.invalid/";
 await assert.rejects(context.check(t),e=>e.webStatus==="WEB_BOUNDARY_REINSPECTION_REQUIRED");
}
console.log("BOUNDARY_IDENTITY_DRIFT_DENIED");
