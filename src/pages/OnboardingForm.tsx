import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import type { Session, SupabaseClient } from "@supabase/supabase-js";
import { documentAvailable, ONBOARDING_NOTICE_VERSION, GOVERNMENT_ID_RETENTION_VERSION, type LocalApplication, type LocalDocument, type LocalReview } from "../lib/onboarding";
import { getAgeOnDate } from "../lib/onboarding";
import "./OnboardingLocalPage.css";
import "./OnboardingGuided.css";
import { trackRegistrationMilestone } from "../lib/analytics";
import { useAccount, accountMembershipLevelsEnabled, accountMembershipLabel, applicationStatusLabel, sharedMobileConfirmedLabel } from "../context/AccountContext";
import { PhoneVerification } from "../components/PhoneVerification";
import { PhoneNumberField } from "../components/PhoneNumberField";
import { AvatarSettings } from "../components/AvatarSettings";
import { ApplicationUpdates } from "../components/ApplicationUpdates";
import { OnboardingPdfPreview } from "../components/OnboardingPdfPreview";
import { isOnboardingPdf, maxOnboardingFileBytes } from "../lib/onboardingPdf";

export function OnboardingForm({ client, requestDocument, localLogin, initialUserId, onBusyChange, onApplicationUpdate }: { initialUserId?: string; client: SupabaseClient | null; requestDocument: (id: string, file?: File) => Promise<Response>; localLogin?: (event: FormEvent<HTMLFormElement>) => Promise<Session>; onBusyChange?: (busy: boolean) => void; onApplicationUpdate?: () => void }) {
  const local = Boolean(localLogin);
  const { account } = useAccount();
  const levelsEnabled = accountMembershipLevelsEnabled(account);
  const mobileConfirmation = account?.verification?.mobile
    ? account.mobile_verification_method === "staff_shared" ? sharedMobileConfirmedLabel : "Verified"
    : null;
  const [step, setStep] = useState(0);
  const [managing, setManaging] = useState(false);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [updateBusy, setUpdateBusy] = useState(false);
  const [pendingUpdate, setPendingUpdate] = useState(false);
  const [updateEvidence, setUpdateEvidence] = useState(false);
  const [phoneBusy, setPhoneBusy] = useState(false);
  const proposalChanged = useCallback((pending: boolean, identityChanged = false) => { setPendingUpdate(pending); setUpdateEvidence(pending && identityChanged); }, []);
  const stepHeading = useRef<HTMLHeadingElement>(null);
  const membershipHeading = useRef<HTMLHeadingElement>(null);
  const backToMembership = () => { clearImage(); setManaging(false); window.requestAnimationFrame(() => { membershipHeading.current?.focus(); membershipHeading.current?.scrollIntoView({ block: "start" }); }); };
  const moveTo = (next: number) => { if (avatarBusy || updateBusy || phoneBusy) return; if (next === 0 && basicMember) { backToMembership(); return; } clearImage(); setStep(next); window.requestAnimationFrame(() => { stepHeading.current?.focus(); stepHeading.current?.scrollIntoView({ block: "start" }); }); };
  const [session, setSession] = useState<Session | null>(null);
  const [staff, setStaff] = useState(false);
  const [role, setRole] = useState("member");
  const [ownerAvailable, setOwnerAvailable] = useState(false);
  const [applications, setApplications] = useState<LocalApplication[]>([]);
  const [selected, setSelected] = useState("");
  const [documents, setDocuments] = useState<LocalDocument[]>([]);
  const [reviews, setReviews] = useState<(LocalReview & { reviewer_id?: string; reviewer_role?: string })[]>([]);
  const [uploading, setUploading] = useState<string | null>(null);
  const [uploadErrors, setUploadErrors] = useState<Record<string, string>>({});
  const [idType, setIdType] = useState("pan");
  const pdfSelection = useRef(0);
  const [idPdf, setIdPdf] = useState<{ file: File; selection: number } | null>(null);
  const [idPdfImage, setIdPdfImage] = useState<File | null>(null);
  const [files, setFiles] = useState<Record<string, boolean>>({});
  const [received, setReceived] = useState(false);
  const confirmation = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const running = useRef<symbol | null>(null);
  const operationBusy = busy || avatarBusy || updateBusy || phoneBusy;
  useEffect(() => { onBusyChange?.(operationBusy); }, [operationBusy, onBusyChange]);
  useEffect(() => () => { onBusyChange?.(false); }, [onBusyChange]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [imageUrl, setImageUrl] = useState("");
  const imageRef = useRef("");
  const generation = useRef(0);
  const identity = useRef<string | null>(null);
  const application = applications.find((item) => item.user_id === selected);
  const own = selected === session?.user.id;
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  const minor = application ? getAgeOnDate(application.date_of_birth, today) < 18 : false;
  const clearImage = () => { if (imageRef.current) URL.revokeObjectURL(imageRef.current); imageRef.current = ""; setImageUrl(""); };
  const clearSensitive = () => { generation.current++; running.current = null; setBusy(false); setStep(0); setManaging(false); setUpdateBusy(false); setPhoneBusy(false); setPendingUpdate(false); setUpdateEvidence(false); setReceived(false); setIdType("pan"); pdfSelection.current++; setIdPdf(null); setIdPdfImage(null); setFiles({}); setUploadErrors({}); setUploading(null); clearImage(); setError(""); setNotice(""); setApplications([]); setDocuments([]); setReviews([]); setStaff(false); setRole("member"); setOwnerAvailable(false); setSelected(""); };
  const adoptSession = (auth: Session | null) => {
    if (identity.current !== (auth?.user.id ?? null)) { clearSensitive(); identity.current = auth?.user.id ?? null; }
    setSession(auth);
  };
  useEffect(() => () => { generation.current++; if (imageRef.current) URL.revokeObjectURL(imageRef.current); }, []);

  async function refresh(userId = selected, auth = session) {
    if (!client || !auth) return;
    const requestGeneration = ++generation.current;
    const roles = await client.from("staff_roles").select("role").eq("user_id", auth.user.id);
    if (roles.error) throw roles.error;
    const applicationQuery = client.from("basic_onboarding_applications").select("*");
    const apps = await (initialUserId ? applicationQuery.eq("user_id", initialUserId) : local ? applicationQuery : applicationQuery.eq("user_id", auth.user.id)).order("created_at", { ascending: false });
    if (apps.error) throw apps.error;
    const target = userId || auth.user.id;
    const [docs, history] = await Promise.all([
      client.from("onboarding_documents").select("*").eq("user_id", target).order("created_at", { ascending: false }),
      client.from("onboarding_reviews").select(local ? "id,decision,reason,created_at" : "id,decision,reason,created_at,reviewer_id,reviewer_role").eq("user_id", target).order("created_at", { ascending: false }),
    ]);
    if (docs.error) throw docs.error;
    if (history.error) throw history.error;
    if (requestGeneration !== generation.current || identity.current !== auth.user.id) return;
    const nextRole = ["super_admin", "admin", "membership_reviewer"].find((value) => roles.data.some((row) => row.role === value)) || "member";
    setRole(nextRole); setStaff(nextRole !== "member");
    if (!local && nextRole === "super_admin" && target === auth.user.id) {
      const summary = await client.rpc("get_basic_account_summary");
      if (requestGeneration !== generation.current || identity.current !== auth.user.id) return;
      setOwnerAvailable(!summary.error && Boolean(summary.data?.owner_approval_available));
    } else setOwnerAvailable(false);
    if (target !== selected) { setPendingUpdate(false); setUpdateEvidence(false); }
    setApplications(apps.data); setSelected(target); setDocuments(docs.data); setReviews(history.data as unknown as (LocalReview & { reviewer_id?: string; reviewer_role?: string })[]);
  }
  async function run(action: () => Promise<void>) {
    if (running.current) return;
    const operation = Symbol();
    running.current = operation;
    setBusy(true); setError(""); setNotice("");
    try {
      await action();
    } catch (failure) {
      if (running.current === operation) setError(failure instanceof Error ? failure.message : (failure as { message?: string }).message || "Request failed. Please try again.");
    } finally {
      if (running.current === operation) {
        running.current = null;
        setBusy(false);
      }
    }
  }
  async function refreshApplicationUpdate() {
    await refresh();
    onApplicationUpdate?.();
  }
  useEffect(() => {
    if (!client) return;
    let active = true;
    const restore = (auth: Session | null) => {
      if (!active) return;
      adoptSession(auth);
      if (auth) void run(() => refresh(initialUserId || auth.user.id, auth));
      else clearSensitive();
    };
    const initialGeneration = generation.current;
    void client.auth.getSession().then(({ data, error }) => { if (!active || generation.current !== initialGeneration) return; if (error) setError(error.message); else restore(data.session); });
    const { data } = client.auth.onAuthStateChange((_event, auth) => {
      if (!active) return;
      adoptSession(auth);
      const authGeneration = generation.current;
      window.setTimeout(() => { if (generation.current === authGeneration) restore(auth); }, 0);
    });
    return () => { active = false; generation.current++; data.subscription.unsubscribe(); };
  }, [client, initialUserId]);
  useEffect(() => {
    if (!session) return;
    const reload = () => {
      clearImage();
      if (!running.current) void refresh().catch(() => {});
    };
    window.addEventListener("focus", reload);
    return () => window.removeEventListener("focus", reload);
  }, [session, selected]);
  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await run(async () => { const auth = await localLogin!(event); adoptSession(auth); await refresh(initialUserId || auth.user.id, auth); });
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const fields = new FormData(event.currentTarget);
    await run(async () => {
      const savingUser = session?.user.id;
      if (fields.get("privacy_notice") !== "accepted") throw new Error("Accept the privacy notice before submitting.");
      if (!/^\+[1-9]\d{7,14}$/.test(String(fields.get("phone") || ""))) throw new Error("Choose a country code and enter a valid mobile number.");
      const linkedinUrl = String(fields.get("linkedin_url") || "").trim();
      if (!/^https:\/\/(www\.)?linkedin\.com\/in\/[A-Za-z0-9_%_-]+\/?$/.test(linkedinUrl)) throw new Error("Enter your personal LinkedIn profile URL, for example https://www.linkedin.com/in/your-profile.");
      const result = await client!.rpc(application ? "resubmit_basic_onboarding" : "submit_basic_onboarding", {
        p_full_name: fields.get("full_name"), p_phone: fields.get("phone"), p_linkedin_url: linkedinUrl, p_date_of_birth: fields.get("date_of_birth"), p_notice_version: ONBOARDING_NOTICE_VERSION,
      });
      if (result.error) throw result.error;
      if (identity.current !== savingUser) return;
      if (!local) trackRegistrationMilestone("details_saved");
      await refresh(); setNotice(local ? "Details saved. Submit both synthetic images, then submit your application." : "Details saved. Submit your photo and ID, then submit your application."); if (identity.current === savingUser) moveTo(2);
    });
  }
  useEffect(() => { const kind = Object.keys(uploadErrors).find(key => uploadErrors[key]); if (kind) document.getElementById(`upload-error-${kind}`)?.focus(); }, [uploadErrors]);
  useEffect(() => { if (received) confirmation.current?.showModal?.(); else confirmation.current?.close?.(); }, [received]);
  async function finalize() {
    const userId = session?.user.id;
    await run(async () => {
      const result = await client!.rpc("submit_basic_application_for_review", { p_expected_revision: application?.revision });
      if (result.error) throw result.error;
      if (identity.current !== userId) return;
      await refresh();
      if (identity.current !== userId) return;
      if (!local) trackRegistrationMilestone("application_submitted");
      setReceived(true); window.dispatchEvent(new Event("armature:account-changed"));
    });
  }
  async function upload(kind: "photo" | "government_id", event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const fields = new FormData(event.currentTarget);
    const fileInput = event.currentTarget.elements.namedItem("file") as HTMLInputElement | null;
    let file = fileInput?.files?.[0];
    const uploadUserId = session?.user.id;
    setUploadErrors(current => ({ ...current, [kind]: "" }));
    await run(async () => {
      try {
      const reservedIdType = documents.find(item => item.kind === "government_id" && documentAvailable(item))?.id_type;
      const selectedIdType = reservedIdType || fields.get("id_type");
      if (file?.size && isOnboardingPdf(file)) {
        if (kind !== "government_id" || !["aadhaar", "passport"].includes(String(selectedIdType))) {
          throw new Error("PDF is available for Aadhaar and passport only. Choose a PNG or JPEG.");
        }
        if (idPdf?.file !== file || idPdf.selection !== pdfSelection.current || !idPdfImage) {
          throw new Error("Preview the ID page before submitting the PDF.");
        }
        if (fields.get("id_pdf_reviewed") !== "yes") {
          throw new Error("Confirm you reviewed the ID page before submitting.");
        }
        file = idPdfImage;
      }
      if (!file?.size || file.size > maxOnboardingFileBytes) throw new Error("Choose a PNG or JPEG image up to 5 MiB.");
      if (!file.type || file.type === "application/octet-stream") {
        const signature = new Uint8Array(await file.slice(0, 8).arrayBuffer());
        const pngSignature = [137, 80, 78, 71, 13, 10, 26, 10];
        const png = pngSignature.every((byte, index) => signature[index] === byte);
        const jpeg = signature[0] === 255 && signature[1] === 216 && signature[2] === 255;
        if (png || jpeg) file = new File([file], file.name, { type: png ? "image/png" : "image/jpeg" });
      }
      if (identity.current !== uploadUserId) return;
      if (!["image/png", "image/jpeg"].includes(file.type)) {
        throw new Error("Choose a PNG or JPEG image. If your phone saved an HEIC photo, export a JPEG copy and try again.");
      }
      let document = documents.find((item) => item.kind === kind && documentAvailable(item));
      if (!document) {
        const reserved = await client!.rpc("reserve_onboarding_document", { p_kind: kind, p_id_type: kind === "government_id" ? selectedIdType : null });
        if (reserved.error) throw reserved.error;
        if (identity.current !== uploadUserId) return;
        document = reserved.data as LocalDocument;
        setDocuments(current => [document!, ...current.filter(item => item.id !== document!.id)]);
      }
      if (kind === "government_id") {
        if (fields.get("id_retention") !== "accepted") throw new Error("Accept the government ID retention notice before uploading.");
        const consent = await client!.rpc("accept_government_id_retention", { p_document_id: document.id, p_notice_version: GOVERNMENT_ID_RETENTION_VERSION });
        if (consent.error) throw consent.error;
        if (identity.current !== uploadUserId) return;
      }
      const userId = session?.user.id;
      setUploading(kind);
      try {
        const response = await requestDocument(document.id, file);
        if (!response.ok) throw new Error("Upload could not be confirmed. Please try again.");
        if (identity.current !== userId) return;
        await refresh();
        if (identity.current !== userId) return;
        if (kind === "government_id") { pdfSelection.current++; setIdPdf(null); setIdPdfImage(null); }
        if (!local) trackRegistrationMilestone(kind === "photo" ? "photo_uploaded" : "government_id_uploaded");
        setNotice(application?.status === "approved" ? "Upload checked. Staff can review this evidence with your proposed changes. Your existing approval is unchanged." : "Upload checked. Confirm its uploaded status below before submitting your application.");
      } finally { if (identity.current === userId) setUploading(null); }
      } catch (failure) {
        if (identity.current !== uploadUserId) return;
        setUploadErrors(current => ({ ...current, [kind]: failure instanceof Error ? failure.message : (failure as { message?: string }).message || "Upload failed. Please try again." }));
        throw failure;
      }
    });
  }
  async function review(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const fields = new FormData(event.currentTarget);
    const decision = (event.nativeEvent as SubmitEvent).submitter?.getAttribute("value");
    await run(async () => {
      const result = decision === "corrections" ? await client!.rpc("request_onboarding_corrections", { p_user_id: selected, p_reason: fields.get("reason"), p_expected_revision: application?.revision }) : await client!.rpc("review_basic_onboarding", {
        p_user_id: selected, p_decision: decision, ...(!local ? { p_reason: fields.get("reason") || null } : {}), p_expected_revision: application?.revision,
        p_guardian_email: fields.get("guardian_email") || null, p_guardian_evidence: fields.get("guardian_evidence") || null,
        p_guardian_received_at: fields.get("guardian_received_at") ? new Date(String(fields.get("guardian_received_at"))).toISOString() : null,
      });
      if (result.error) throw result.error;
      clearImage(); await refresh(); window.dispatchEvent(new Event("armature:account-changed")); setNotice("Review recorded. No paid access has been granted.");
    });
  }
  const submitted = Boolean(application?.submitted_at && application.submitted_revision === application.revision);
  const hasDocument = (kind: string) => documents.some(item => item.kind === kind && item.uploaded_at && documentAvailable(item));
  const completeDocuments = ["photo", "government_id"].every(hasDocument);
  const guided = own && !initialUserId;
  const basicMember = guided && levelsEnabled && account?.user_id === session?.user.id && account?.membership_level === "basic";
  const basicHome = basicMember && !managing;
  const identityApproved = application?.status === "approved";
  const identityInReview = application?.status === "pending" && submitted;
  const verificationStep = !application || application.status === "corrections_requested" ? 1 : identityApproved && !account?.verification?.mobile ? 2 : application.status !== "pending" || submitted || completeDocuments ? 4 : 3;
  const summaryMode = guided && !basicMember && !managing && Boolean((application?.status === "pending" && submitted) || (application && ["approved", "rejected", "revoked"].includes(application.status)));
  const stepLabels = ["Your membership", "Your details", "Mobile number", "Private documents", "Review & submit"];
  const stepDone = [Boolean(account?.verification?.email || session?.user.email_confirmed_at), Boolean(application && application.status !== "corrections_requested"), Boolean(account?.verification?.mobile), completeDocuments || application?.status === "approved", submitted || application?.status === "approved"];
  const sectionVisible = (index: number) => !guided || (!summaryMode && !basicHome && step === index);
  const applicationDetails = application && <dl className="ol-details"><dt>Name</dt><dd>{application.full_name}</dd><dt>Email</dt><dd>{application.email}</dd><dt>Phone</dt><dd>{application.phone}</dd><dt>LinkedIn</dt><dd>{application.linkedin_url}</dd><dt>Date of birth</dt><dd>{application.date_of_birth}</dd></dl>;
  return <div className={`onboarding-local${guided ? " onboarding-guided" : ""}`}><header className="page-hero"><div className="wrap"><p className="eyebrow">{local ? "Local verification study" : basicMember ? basicHome ? "Your membership" : "Optional identity verification" : "Free membership registration"}</p><h1 ref={membershipHeading} tabIndex={-1}>{basicMember ? basicHome ? "You're already a Basic member." : identityInReview ? "Your identity review." : identityApproved ? "Your verification." : "Apply for Verified membership." : initialUserId || (staff && selected && !own) ? "Membership review" : guided ? summaryMode ? "Your membership status" : "Complete your membership." : levelsEnabled ? "Your membership" : application?.status === "approved" ? "Your basic membership" : "Start your process"}</h1><p className="lede">{basicMember ? basicHome ? "Your email is confirmed. Start learning now, or choose identity verification when you’re ready." : "Verification is optional. Your Basic membership stays active throughout." : "One clear step at a time. Free identity review, separate from paid access."}</p><p className="ol-notice" hidden={guided && !local}>{local ? "Synthetic test accounts and images only. This page connects exclusively to the isolated database on this computer. Do not upload a real ID. Production and payments remain disabled." : levelsEnabled ? "Confirmed email gives you Basic membership and free-course access. Approved identity and mobile verification unlock Verified membership. An active qualifying workspace subscription adds Premium during its term." : "Basic registration is free. Staff approval verifies your registration; it does not include paid space or equipment access."}</p></div></header>
    <section className="section"><div className="wrap">
      {busy && <p role="status">Saving or loading…</p>}{error && <p className="ol-feedback" role="alert">{error}</p>}{notice && <p className="ol-feedback" role="status">{notice}</p>}
      {!client ? <p role="alert">Registration is currently unavailable. Please contact the lab.</p> : !session ? local ? <form className="ol-form" onSubmit={login}><h2>Sign in to the local test</h2><label>Email<input name="email" type="email" required autoComplete="username" /></label><label>Password<input name="password" type="password" required autoComplete="current-password" /></label><button className="button" disabled={busy}>Sign in</button><p>Use a seeded synthetic account. No real account registration or email delivery is enabled here.</p></form> : <p><Link className="button" to="/auth" state={{ from: "/onboarding" }}>Start your process</Link></p> : <>
        <div className="ol-toolbar"><p>Signed in as <strong>{session.user.email}</strong>{staff && (role === "membership_reviewer" ? " · Staff reviewer" : role === "super_admin" ? " · Super admin" : " · Admin reviewer")}</p><button className="button secondary" disabled={busy || avatarBusy || updateBusy || phoneBusy} onClick={() => void run(async () => { clearImage(); await refresh(); setNotice("Status refreshed."); })}>Refresh status</button><button className="button secondary" disabled={busy || avatarBusy || updateBusy || phoneBusy} onClick={() => void run(async () => { adoptSession(null); clearSensitive(); await client!.auth.signOut(); })}>Sign out</button></div>
        {staff && local && !initialUserId && <label className="ol-selector">Application to review<select value={selected} disabled={busy || updateBusy} onChange={(event) => { const id = event.target.value; generation.current++; clearImage(); setDocuments([]); setReviews([]); setPendingUpdate(false); setUpdateEvidence(false); setSelected(id); void run(() => refresh(id)); }}><option value={session.user.id}>My registration</option>{applications.filter((item) => item.user_id !== session.user.id).map((item) => <option key={item.user_id} value={item.user_id}>{item.full_name} — {item.status}</option>)}</select></label>}
        {staff && !local && !initialUserId && <p><Link to={"/admin/members"}>Open membership reviews</Link></p>}
        {basicMember && <section className="og-current-membership" aria-label="Current membership"><div><strong>Basic member · active</strong><p>Email confirmed. No identity documents required for Basic.</p></div><a href="https://courses.armatureailabs.com/">Browse free courses ↗</a></section>}
        {basicHome && <section className="og-membership-home" aria-label="Your membership choices">
          <article className="og-basic-panel"><p className="eyebrow">Your current membership · active</p><h2>Basic membership.</h2><p>Your free membership is ready. You don’t have to complete an identity application to start using it.</p><ul className="ol-checklist"><li>✓ Email confirmed</li><li>✓ Published free courses available</li><li>✓ No identity documents required for Basic</li></ul><a className="button" href="https://courses.armatureailabs.com/">Stay Basic · browse free courses</a><p className="og-membership-note">Not ready to share an ID? You can stay Basic. Verification is your choice.</p></article>
          <article><p className="eyebrow">Optional next step · free</p><h2>{identityApproved ? "Your identity is approved." : identityInReview ? "Your identity application is in review." : application?.status === "corrections_requested" ? "Changes requested." : application?.status === "rejected" ? "Your identity application was rejected." : "Become Verified."}</h2><p>{identityApproved ? "Your existing approval is preserved, even when private document copies expire. Complete mobile verification for Verified membership." : identityInReview ? "Your details and documents have been received for staff review. Your Basic membership stays active while you wait." : application?.status === "corrections_requested" ? "Review the staff feedback and save the requested corrections before resubmitting. Your Basic membership stays active." : application?.status === "rejected" ? "Read the staff decision in your review status. Your Basic membership stays active; a rejected application does not approve your identity." : "Complete identity review and mobile verification when you want Verified membership."}</p>
            <ul className="og-requirements"><li><span>Personal details</span><strong>{application?.status === "corrections_requested" ? "Changes needed" : application ? "Saved" : "Needed"}</strong></li>{identityApproved ? <li><span>Identity review</span><strong>Approved</strong></li> : identityInReview ? <li><span>Identity review</span><strong>Pending staff review</strong></li> : ["photo", "government_id"].map(kind => <li key={kind}><span>{kind === "photo" ? "Verification photo" : "Government ID"}</span><strong>{hasDocument(kind) ? "Ready" : "Still needed"}</strong></li>)}<li><span>Mobile verification</span><strong>{mobileConfirmation ?? "Still needed"}</strong></li></ul>
            <button className="button secondary" disabled={operationBusy} onClick={() => { setManaging(true); moveTo(verificationStep); }}>{identityApproved && !account?.verification?.mobile ? "Verify mobile number" : identityInReview || application && ["rejected", "revoked"].includes(application.status) ? "View review status" : application ? "Continue verification" : "Start verification"}</button>{identityApproved && <button className="button secondary" disabled={operationBusy} onClick={() => { setManaging(true); moveTo(4); }}>Review application</button>}<p className="og-membership-note">Continuing here does not change your current membership. Both approved identity and verified mobile are required to become Verified.</p><Link to="/join#premium-plans">Explore Premium plans</Link>
          </article>
        </section>}
        {guided && summaryMode && <section className="og-summary" aria-label="Your application status"><p className="eyebrow">Your progress</p><h2>{application?.status === "approved" ? "Your identity is approved." : application?.status === "pending" && submitted ? "Your application is in review." : applicationStatusLabel(application?.status || "pending", levelsEnabled)}</h2><p>{application?.status === "approved" ? "Your existing approval is preserved. You do not need to upload your ID again just because a verification copy has expired." : application?.status === "pending" && submitted ? "Your details and documents have been received. An authorised reviewer will review your application." : "Read the decision below. Signing in does not restore revoked membership or approve a rejected application."}</p><ul className="ol-checklist"><li>Current membership: {account ? accountMembershipLabel(account) : "Check your account status"}</li><li>Identity: {application?.status === "approved" ? "Approved" : applicationStatusLabel(application?.status || "pending", levelsEnabled)}</li><li>Mobile: {mobileConfirmation ?? "Verification required for Verified membership"}</li></ul><div className="ol-actions"><button className="button" disabled={busy || avatarBusy || updateBusy || phoneBusy} onClick={() => { setManaging(true); moveTo(4); }}>Review application</button><button className="button secondary" disabled={busy || avatarBusy || updateBusy || phoneBusy} onClick={() => { setManaging(true); moveTo(account?.verification?.mobile ? 1 : 2); }}>Manage my registration</button><a href="https://courses.armatureailabs.com/">{levelsEnabled && account?.membership_level === "verified" ? "Stay Verified · browse free courses" : "Browse free courses"}</a><Link to="/join#premium-plans">Explore Premium plans</Link></div>{application?.status === "approved" && <p>You can stay Verified without a paid plan once your mobile is verified. Premium is optional and applies only during an active qualifying workspace subscription. See the bookings page for current options.</p>}{reviews.length > 0 && <div className="ol-history"><h3>Review history</h3>{reviews.map(item => <p key={item.id}><strong>{item.decision.replaceAll("_", " ")}</strong>{item.reason && ` · ${item.reason}`}</p>)}</div>}</section>}
        <div className={guided ? "og-journey" : undefined} hidden={summaryMode || basicHome}>
        {guided && <aside className="og-sidebar"><nav aria-label="Registration steps"><ol>{stepLabels.map((label, index) => <li key={label}><button type="button" aria-current={step === index ? "step" : undefined} disabled={busy || avatarBusy || updateBusy || phoneBusy} onClick={() => moveTo(index)}><span aria-hidden="true">{stepDone[index] ? "✓" : index + 1}</span>{label}<span className="sr-only">{stepDone[index] ? " — completed" : ""}</span></button></li>)}</ol></nav><p>You don’t need a paid plan to become Verified. Premium follows an active qualifying workspace subscription.</p>{managing && <button className="button secondary" disabled={busy || avatarBusy || updateBusy || phoneBusy} onClick={backToMembership}>{basicMember ? "Back to your membership" : "Back to status"}</button>}</aside>}
        <div className={guided ? "og-surface" : undefined}>
        {guided && <><p className="eyebrow">Step {step + 1} of 5</p><h2 ref={stepHeading} tabIndex={-1} className="og-step-heading">{stepLabels[step]}</h2></>}
        {guided && step === 0 && <section aria-label="Membership levels"><p>Choose how far you want to go. You can stay Basic, become Verified for free, or explore a paid workspace plan when you need one.</p><div className="og-tiers"><article><p className="eyebrow">Confirmed email</p><h3>Basic</h3><p>Your account and published free courses. You can stop here; identity documents are only needed when you choose verification.</p><a href="https://courses.armatureailabs.com/">Stay Basic · browse free courses</a></article><article><p className="eyebrow">Identity + mobile</p><h3>Verified</h3><p>Approved identity and a verified mobile number. Eligible for equipment rentals, with workspace access, training and separate charges. You can stay Verified without a paid plan.</p><button type="button" className="button secondary" onClick={() => moveTo(1)}>Become Verified</button></article><article><p className="eyebrow">Active workspace plan</p><h3>Premium</h3><p>Verified membership plus an active qualifying paid workspace subscription, during its term. Explore current workspace options.</p><Link to="/join#premium-plans">Explore Premium plans</Link></article></div><p className="ol-notice">{account ? `Current status: ${accountMembershipLabel(account)}. ` : ""}Roles are separate from membership. This process does not purchase a subscription or enable paid bookings.</p></section>}
        {guided && step === 2 && <><p>You can submit your identity application before verifying your mobile. Both are needed for Verified membership.</p>{levelsEnabled && client ? <PhoneVerification key={session.user.id} client={client} showHeading={false} onBusyChange={setPhoneBusy} userId={session.user.id} initialPhone={own ? application?.phone : undefined} onVerified={() => refresh()} /> : <p>Mobile verification is not enabled for this account yet. You can continue with your identity application.</p>}</>}
        <div className="ol-grid"><div id="registration-details" hidden={!sectionVisible(1)}>
          <h2>{own ? "Your registration" : "Applicant details"}</h2>
          {application && <p className="ol-status">Status: <strong>{application.status === "pending" ? submitted ? "Pending review" : basicMember ? "Identity application not submitted" : "Registration incomplete" : levelsEnabled ? applicationStatusLabel(application.status, true) : application.status.replaceAll("_", " ")}</strong></p>}
          {own && (!application || application.status === "corrections_requested") ? <form key={application?.status || "new"} className="ol-form" onSubmit={submit}><label>Full name<input name="full_name" required minLength={2} maxLength={120} defaultValue={application?.full_name} /></label><label>Verified email<input value={session.user.email || ""} readOnly /></label><PhoneNumberField label="Phone number" name="phone" defaultValue={application?.phone} /><label>Your LinkedIn profile (required)<input name="linkedin_url" type="url" required aria-describedby="linkedin-help" placeholder="https://www.linkedin.com/in/your-profile" defaultValue={application?.linkedin_url} /></label><p id="linkedin-help">Use your personal LinkedIn profile URL, beginning https://www.linkedin.com/in/. A company page cannot be used.</p><label>Date of birth<input name="date_of_birth" type="date" required defaultValue={application?.date_of_birth} /></label><p>Minimum age: 16. For applicants aged 16–17, a guardian must email hello@armatureailabs.com with the member’s name and registered email, the guardian’s name and relationship, and explicit permission. Staff must review this email before approval.</p><label className="ol-consent"><input name="privacy_notice" type="checkbox" value="accepted" required /> I accept the <a href="/privacy" target="_blank" rel="noreferrer">privacy notice</a> (26 September 2026 · release 1), including manual identity review. Verification photos expire after 30 days; government ID retention requires the separate choice below.</label><button className="button" disabled={busy}>{application ? "Save corrections and continue" : "Save details and continue"}</button></form> : application ? applicationDetails : <p>Select an application.</p>}
          {guided && application && <button type="button" className="button secondary" disabled={busy || avatarBusy || updateBusy || phoneBusy} onClick={() => moveTo(4)}>Review and update details</button>}

          {reviews.length > 0 && <div className="ol-history"><h3>Review history</h3><ul>{reviews.map((item) => <li key={item.id}><strong>{item.decision.replaceAll("_", " ")}</strong> · {new Date(item.created_at).toLocaleString()}{item.reason && <p>{item.reason}</p>}{["admin", "super_admin"].includes(role) && item.reviewer_id && <p>Reviewer: {item.reviewer_id} · {item.reviewer_role?.replaceAll("_", " ") || "Admin"}</p>}</li>)}</ul></div>}
        </div><div id="private-documents" hidden={!sectionVisible(3)}><h2>Private documents</h2><p>{application?.status === "approved" ? updateEvidence ? "If your proposed changes need new identity evidence, submit it here for private review. Your existing identity approval remains active." : "Your identity approval is preserved when verification copies expire. New evidence is needed only for proposed changes to your name or date of birth." : "Choose each file, then submit it for a private security scan. An optional member avatar does not replace the required verification photo."}</p><p>PNG or JPEG, up to 5 MiB each. Aadhaar and passport also accept a PDF up to 15 MB. Verification photos expire after 30 days. With your explicit agreement, your government ID is retained while you want equipment rental eligibility. Identity review is performed only by authorised staff or admins, never AI or LLMs. Security scans check for malware and validate image files; they do not read or assess your identity.</p>
          {application && ["photo", "government_id"].map((value) => { const kind = value as "photo" | "government_id"; const document = documents.find((item) => item.kind === kind && documentAvailable(item)); const currentIdType = document?.id_type || idType; const allowPdf = kind === "government_id" && ["aadhaar", "passport"].includes(currentIdType); return <div className="ol-document" key={kind}><h3>{kind === "photo" ? "Verification photo" : "Government ID"}</h3>{document?.uploaded_at ? <><p className="ol-uploaded" role="status">{kind === "photo" ? "Photo Uploaded" : "Government ID Uploaded"}</p><p>{document.expires_at === "infinity" ? "Government ID retained for equipment rental eligibility. To end retention and request deletion, contact privacy@armatureailabs.com. A fresh ID review may be needed for future rentals." : `Private copy expires ${new Date(document.expires_at).toLocaleString()}.`}</p>{own && kind === "government_id" && document.expires_at !== "infinity" && <form onSubmit={event => { event.preventDefault(); void run(async () => { const result = await client!.rpc("accept_government_id_retention", { p_document_id: document.id, p_notice_version: GOVERNMENT_ID_RETENTION_VERSION }); if (result.error) throw result.error; await refresh(); }); }}><label className="ol-consent"><input type="checkbox" required /> I agree to retain this government ID privately while I want equipment rental eligibility. I can request deletion at privacy@armatureailabs.com; future rentals may need a fresh ID review.</label><button className="button secondary" disabled={busy}>Keep ID for equipment rentals</button></form>}<button className="button secondary" disabled={busy} onClick={() => void run(async () => { const documentGeneration = generation.current; const response = await requestDocument(document.id); const bytes = new Uint8Array(await response.arrayBuffer()); if (generation.current !== documentGeneration) return; clearImage(); imageRef.current = URL.createObjectURL(new Blob([bytes], { type: bytes[0] === 137 ? "image/png" : "image/jpeg" })); setImageUrl(imageRef.current); })}>View {kind === "photo" ? "photo" : "government ID"}</button></> : <p>No current upload.</p>}{uploadErrors[kind] && <p id={`upload-error-${kind}`} tabIndex={-1} className="ol-feedback" role="alert">{uploadErrors[kind]}</p>}{own && (application.status === "pending" || (application.status === "approved" && updateEvidence)) && !document?.uploaded_at && <form className="ol-form" onSubmit={(event) => void upload(kind, event)}>{kind === "government_id" && <label>ID type<select name="id_type" value={currentIdType} disabled={Boolean(document) || busy} onChange={event => { setIdType(event.target.value); pdfSelection.current++; setIdPdf(null); setIdPdfImage(null); setFiles(current => ({ ...current, government_id: false })); }}><option value="pan">PAN card</option><option value="aadhaar">Aadhaar card</option><option value="passport">Passport</option></select><span>For Aadhaar, permanently mask the first eight digits before choosing the file. PAN or passport are alternatives.</span>{allowPdf && <span>PDF up to 15 MB. JPG or PNG up to 5 MiB.</span>}</label>}<label>{local ? "Synthetic " : ""}{kind === "photo" ? "photo" : "government ID"} image<input key={kind === "government_id" ? currentIdType : kind} name="file" type="file" accept={allowPdf ? "image/png,image/jpeg,application/pdf,.pdf" : "image/png,image/jpeg"} required disabled={busy} onChange={event => { const file = event.target.files?.[0]; if (kind === "government_id") { const selection = ++pdfSelection.current; setIdPdf(allowPdf && file && isOnboardingPdf(file) ? { file, selection } : null); setIdPdfImage(null); } setFiles(current => ({ ...current, [kind]: Boolean(file) })); }} /></label>{allowPdf && idPdf && <OnboardingPdfPreview key={idPdf.selection} file={idPdf.file} onReady={image => { if (pdfSelection.current === idPdf.selection) setIdPdfImage(image); }} />}{allowPdf && idPdf && idPdfImage && <label className="ol-consent"><input name="id_pdf_reviewed" type="checkbox" value="yes" required /> I checked that the preview shows a readable ID{currentIdType === "aadhaar" ? " with the first eight Aadhaar digits masked" : ""}.</label>}{kind === "government_id" && <label className="ol-consent"><input name="id_retention" type="checkbox" value="accepted" required /> I agree to retain my government ID privately while I want equipment rental eligibility. Only authorised staff or admins manually review it. I can request deletion at privacy@armatureailabs.com; future rentals may need a fresh ID review.</label>}<button className="button secondary" disabled={busy || !files[kind] || (kind === "government_id" && Boolean(idPdf) && !idPdfImage)}>Submit {kind === "photo" ? "photo" : "government ID"}</button>{uploading === kind && <p role="status">Uploading and scanning {kind === "photo" ? "photo" : "government ID"}… Please wait for confirmation.</p>}</form>}</div>; })}
          {!application && <p>Save your registration first to upload documents.</p>}
          {imageUrl && <div className="ol-image"><button className="button secondary" onClick={clearImage}>Close image</button><img src={imageUrl} alt={local ? "Private synthetic verification document" : "Private verification document"} /></div>}
          {staff && !own && application && (role === "membership_reviewer" ? application.status === "pending" : ["pending", "rejected"].includes(application.status)) && <form key={`${application.user_id}:${application.revision}:${application.status}`} className="ol-form ol-review" onSubmit={review}><h3>Independent staff review</h3><p>Review identity documents only in this protected portal. Do not download, screenshot or retain copies. Do not approve an unmasked Aadhaar copy. After upload deletion, retain only the verification result.</p>{minor && <><p>Review the actual guardian permission email. Record its reference, not a copy of its contents. A member-entered email alone is not consent.</p><label>Guardian email<input name="guardian_email" type="email" /></label><label>Guardian email reference<input name="guardian_evidence" minLength={10} maxLength={300} /></label><label>Guardian email received at<input name="guardian_received_at" type="datetime-local" /></label></>}{role !== "membership_reviewer" && <label>Correction instructions / decision reason<textarea name="reason" minLength={10} maxLength={1000} rows={3} /></label>}<p>Correction requests require clear instructions. Identity approval requires both unexpired uploads{minor ? " and reviewed guardian evidence" : ""}.{levelsEnabled && " Mobile verification is a separate requirement for Verified membership and cannot be bypassed here."}</p>{pendingUpdate && <p>Review or withdraw the proposed changes before approving this identity application.</p>}<div className="ol-actions"><button className="button" name="decision" value="approved" disabled={busy || updateBusy || pendingUpdate || application.status !== "pending" || !completeDocuments || !submitted}>{levelsEnabled ? "Approve identity application" : "Approve registration"}</button>{role !== "membership_reviewer" && <><button className="button secondary" name="decision" value="corrections" disabled={busy}>Request corrections</button><button className="button secondary" name="decision" value="rejected" disabled={busy || application.status !== "pending"}>Reject registration</button></>}</div></form>}
          {own && ownerAvailable && application?.status === "pending" && <form className="ol-form ol-review" onSubmit={(event) => { event.preventDefault(); void run(async () => {
            const result = await client!.rpc("approve_owner_basic_membership", { p_expected_revision: application.revision, p_confirm: true });
            if (result.error) throw result.error;
            clearImage(); await refresh(); window.dispatchEvent(new Event("armature:account-changed")); setNotice(levelsEnabled ? "Owner identity approval recorded. Mobile verification is still required for Verified membership; paid access is unchanged." : "Owner approval recorded. Basic membership is approved; paid access is unchanged.");
          }); }}><h3>One-time owner approval</h3><p>{levelsEnabled ? "This audited exception approves only your initial identity application. It does not bypass mobile verification and cannot be reused." : "This audited exception approves only your initial basic membership. It cannot be reused."}</p>{pendingUpdate && <p>Review or withdraw the proposed changes before approving this identity application.</p>}<label className="ol-consent"><input type="checkbox" required /> I confirm the one-time owner exception and have reviewed my complete application.</label><button className="button" disabled={busy || updateBusy || pendingUpdate || !completeDocuments || !submitted}>Confirm owner approval</button></form>}
        </div></div>
        {own && application && <section id="submit-application" className="ol-submit" aria-label="Application review" hidden={!sectionVisible(4)}>
          <h2>Review application</h2>
          <h3>{application.status === "approved" ? "Current approved details" : "Saved application details"}</h3>
          {applicationDetails}
          <h3>Application status</h3>
          <p>{application.status === "pending" ? submitted ? "Pending review" : basicMember ? "Identity application not submitted" : "Registration incomplete" : applicationStatusLabel(application.status, levelsEnabled)} · Revision {application.revision}</p>
          <p>Mobile verification: {mobileConfirmation ?? "Not verified"}.</p>
          {application.submitted_at && <p>Last submitted {new Date(application.submitted_at).toLocaleString()}{application.submitted_revision ? ` · Revision ${application.submitted_revision}` : ""}.</p>}
          {application.status === "approved" && <p>Your existing identity approval remains active. Expired or deleted verification copies do not require a new application. Proposed changes are reviewed separately.</p>}
          {["rejected", "revoked"].includes(application.status) && <p>You can review your saved details and the decision below. Updating details does not restore access or change this decision.</p>}
          <h3>Private document status</h3>
          {(["photo", "government_id"] as const).map(kind => {
            const document = documents.find(item => item.kind === kind && item.uploaded_at && documentAvailable(item)) || documents.find(item => item.kind === kind);
            const available = Boolean(document?.uploaded_at && documentAvailable(document));
            return <div className="ol-document" key={kind}><h4>{kind === "photo" ? "Verification photo" : "Government ID"}</h4>
              <p>{available ? "Uploaded · private copy available" : document?.deleted_at ? "Private copy deleted" : document?.uploaded_at && !documentAvailable(document) ? "Private copy expired" : "No completed upload"}</p>
              {document?.uploaded_at && <p>Uploaded {new Date(document.uploaded_at).toLocaleString()}.</p>}
              {document?.id_type && <p>ID type: {document.id_type.replaceAll("_", " ").toUpperCase()}.</p>}
              {available && <p>{document?.expires_at === "infinity" ? "Retained privately for equipment rental eligibility with your consent." : `Private copy expires ${new Date(document!.expires_at).toLocaleString()}.`}</p>}
            </div>;
          })}
          {guided && <button type="button" className="button secondary" disabled={busy || avatarBusy || updateBusy || phoneBusy} onClick={() => moveTo(3)}>Manage private documents</button>}
          <h3>Review history</h3>
          {reviews.length ? <ul className="ol-checklist">{reviews.map(item => <li key={item.id}><strong>{item.decision.replaceAll("_", " ")}</strong> · {new Date(item.created_at).toLocaleString()}{item.reason && <p>{item.reason}</p>}</li>)}</ul> : <p>No staff decision recorded yet.</p>}
          <ApplicationUpdates key={application.user_id} client={client} application={application} active={sectionVisible(4) || sectionVisible(3)} refreshKey={documents.map(item => [item.id, item.uploaded_at, item.expires_at, item.deleted_at].join(":")).join("|")} onSaved={refreshApplicationUpdate} onBusyChange={setUpdateBusy} onProposalChange={proposalChanged} onDocuments={() => moveTo(3)} />
          {["pending", "corrections_requested"].includes(application.status) && <>
            <h3>Submission</h3>
            <ul className="ol-checklist"><li>✓ Personal details saved</li>{["photo", "government_id"].map(kind => <li key={kind}>{documents.some(item => item.kind === kind && item.uploaded_at && documentAvailable(item)) ? "✓" : "○"} {kind === "photo" ? "Verification photo uploaded" : "Government ID uploaded"}</li>)}<li>{submitted ? "✓ Application submitted for review" : "○ Final submission"}</li></ul>
            {application.status === "pending" && <><p>{submitted ? "Your application has been submitted for staff review. This does not grant paid access." : "You can review these details now. Both current private uploads are required before submission."}</p>{basicMember && !submitted && <div className="ol-notice" id="identity-submission-help"><p>{completeDocuments ? "Your documents are ready. Submitting requests identity review by authorised staff; it does not immediately make you Verified." : "Both a current verification photo and government ID are required for identity review. You can keep using Basic membership without submitting."}</p>{["photo", "government_id"].filter(kind => !hasDocument(kind)).map(kind => <button key={kind} className="button secondary" disabled={operationBusy} onClick={() => moveTo(3)}>{kind === "photo" ? "Add verification photo" : "Add government ID"}</button>)}</div>}<button className="button" aria-describedby={basicMember && !submitted ? "identity-submission-help" : undefined} disabled={busy || updateBusy || !completeDocuments || submitted} onClick={() => void finalize()}>{submitted ? basicMember ? "Identity application submitted" : "Application submitted" : basicMember ? "Submit identity for review" : application.submitted_at ? "Resubmit application" : "Submit application"}</button></>}
            {application.status === "corrections_requested" && <p>Save the requested corrections before resubmitting. <button className="button secondary" disabled={busy || updateBusy} onClick={() => moveTo(1)}>Edit your details</button></p>}
            {minor && <p>Your guardian must email permission to hello@armatureailabs.com. Staff must review it before approval.</p>}
          </>}
        </section>}
        {staff && !own && application && <ApplicationUpdates key={application.user_id} client={client} application={application} onSaved={refreshApplicationUpdate} onBusyChange={setUpdateBusy} onProposalChange={proposalChanged} canReject={["admin", "super_admin"].includes(role)} admin />}
        {guided && step === 4 && !application && <p>Save your details, then upload your verification photo and government ID before submitting your application. <button className="button secondary" disabled={busy || updateBusy} onClick={() => moveTo(1)}>Go to your details</button></p>}
        {own && application && !local && (!guided || step === 3) && <div className="ol-optional-avatar"><AvatarSettings client={client} userId={session.user.id} name={application.full_name} onBusyChange={setAvatarBusy} verificationPhoto={documents.find(item => item.kind === "photo" && Boolean(item.uploaded_at) && documentAvailable(item)) ?? null} /></div>}
        {guided && <div className="og-navigation">{step > 0 ? <button className="button secondary" disabled={busy || avatarBusy || updateBusy || phoneBusy} onClick={() => moveTo(step - 1)}>Back</button> : <span />}{step < 4 && <button className="button" disabled={busy || avatarBusy || updateBusy || phoneBusy || (step === 1 && (!application || application.status === "corrections_requested"))} onClick={() => moveTo(step + 1)}>{step === 0 ? "Continue to verification" : step === 2 && !account?.verification?.mobile ? "Continue with identity review" : step === 3 ? "Review application" : "Continue"}</button>}</div>}
        </div></div>
        </>}
    </div></section><dialog ref={confirmation} className="ol-confirmation" aria-labelledby="received-title" onClose={() => setReceived(false)}><h2 id="received-title">Your details have been received</h2><p>Your application has been submitted for staff review. You can return here to check its status. {levelsEnabled ? "Identity approval and mobile verification are both required for Verified membership. Paid access is separate." : "Basic approval does not include paid access."}</p><button className="button" autoFocus onClick={() => { setReceived(false); if (basicMember) backToMembership(); }}>Done</button></dialog></div>;
}
