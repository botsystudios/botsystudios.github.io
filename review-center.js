const config=window.BOTSY_SUPABASE_CONFIG||{};
const root=document.getElementById("rc-tickets"),authPanel=document.getElementById("rc-auth"),authMessage=document.getElementById("rc-auth-message");
const accountBar=document.getElementById("rc-account"),userLabel=document.getElementById("rc-user");
let supabase,currentUser;
const esc=(v="")=>String(v).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const stars=v=>"★".repeat(Math.max(0,Math.min(5,Number(v)||0)))+"☆".repeat(5-Math.max(0,Math.min(5,Number(v)||0)));
const dateLabel=v=>v?new Date(v).toLocaleDateString(undefined,{month:"short",day:"numeric",year:"numeric"}):"";
function showAuthError(m){authMessage.innerHTML='<div class="rc-message rc-error">'+esc(m)+'</div>'}
function ratingOptions(){return '<option value="">Choose a rating</option><option value="5">5 — Excellent</option><option value="4">4 — Very good</option><option value="3">3 — Good</option><option value="2">2 — Needs improvement</option><option value="1">1 — Poor</option>'}
function submittedMarkup(r){
 const feedback=r.feedback||r.comment||"";
 return '<div class="rc-submitted"><div class="rc-message rc-success">Review published · Thank you for sharing your experience.</div>'+
 '<div class="rc-rating-row"><span>Staff Service</span><strong class="rc-stars">'+stars(r.staff_rating)+'</strong></div>'+
 '<div class="rc-rating-row"><span>Service Efficiency</span><strong class="rc-stars">'+stars(r.efficiency_rating)+'</strong></div>'+
 '<div class="rc-rating-row"><span>Final Product</span><strong class="rc-stars">'+stars(r.final_product_rating)+'</strong></div>'+
 (feedback?'<p>'+esc(feedback)+'</p>':'')+
 '<button class="rc-submit rc-secondary" type="button" data-delete-review="'+esc(r.id)+'">Delete my review</button>'+
 '<small>You can submit a new review for this ticket after deleting the current one.</small></div>';
}
function ticketMarkup(o,r){
 const status=String(o.status).toLowerCase()==="closed"?"Closed":"Completed",id=esc(o.id);
 const service=String(o.service_name||"Botsy Studios project");
 const form='<form class="rc-form" data-order-id="'+id+'" data-service-name="'+esc(service)+'">'+
 '<div class="rc-field"><label for="staff-'+id+'">Staff Service</label><small>Rate the staff member’s professionalism, communication and behaviour.</small><select id="staff-'+id+'" name="staff_rating" required>'+ratingOptions()+'</select></div>'+
 '<div class="rc-field"><label for="efficiency-'+id+'">Service Efficiency</label><small>Rate service quality, delivery speed and how well your requirements were met.</small><select id="efficiency-'+id+'" name="efficiency_rating" required>'+ratingOptions()+'</select></div>'+
 '<div class="rc-field"><label for="product-'+id+'">Final Product</label><small>Rate the final product’s quality, functionality and your overall satisfaction.</small><select id="product-'+id+'" name="final_product_rating" required>'+ratingOptions()+'</select></div>'+
 '<div class="rc-field"><label for="feedback-'+id+'">Written Client Feedback</label><small>Tell us about your experience with Botsy Studios.</small><textarea id="feedback-'+id+'" name="feedback" minlength="5" maxlength="1000" required placeholder="Share your feedback..."></textarea></div>'+
 '<div class="rc-message rc-error" data-form-message hidden></div><button class="rc-submit" type="submit">Publish review</button></form>';
 return '<article class="rc-panel"><div class="rc-ticket-head"><div><h2>'+esc(service)+'</h2><div class="rc-meta"><strong>Product / Service:</strong> '+esc(service)+' · Ticket #'+esc(o.external_order_id||o.id)+' · '+esc(dateLabel(o.created_at))+'</div></div><span class="rc-pill">'+status+'</span></div>'+(r?submittedMarkup(r):form)+'</article>';
}
async function loadReviews(){
 root.innerHTML='<div class="rc-message">Loading your eligible tickets…</div>';
 const {data:identity,error:identityError}=await supabase.from("discord_identities").select("discord_id").eq("user_id",currentUser.id).maybeSingle();
 if(identityError)throw identityError;
 const discordId=String(identity?.discord_id||"");
 if(!discordId){root.innerHTML='<div class="rc-message rc-error">No linked Discord account was found for this login. Sign out and use the Discord account linked to your Botsy client profile.</div>';return}
 const {data:orders,error:ordersError}=await supabase.from("orders").select("id,external_order_id,service_name,status,created_at,updated_at").eq("client_discord_id",discordId).in("status",["completed","closed"]).order("updated_at",{ascending:false});
 if(ordersError)throw ordersError;
 if(!orders?.length){root.innerHTML='<div class="rc-panel"><h2 style="font:700 1.1rem Space Grotesk">No eligible tickets yet</h2><p style="color:#9aacc6;line-height:1.7;font-size:.82rem">When one of your tickets is marked Completed or Closed, it will appear here. You can submit one review per eligible ticket.</p></div>';return}
 const ids=orders.map(o=>o.id);
 const {data:reviews,error:reviewsError}=await supabase.from("client_feedback").select("id,order_id,rating,comment,staff_rating,efficiency_rating,final_product_rating,feedback,created_at").in("order_id",ids);
 if(reviewsError)throw reviewsError;
 const byOrder=new Map((reviews||[]).map(r=>[r.order_id,r]));
 root.innerHTML=orders.map(o=>ticketMarkup(o,byOrder.get(o.id))).join("");
 root.querySelectorAll(".rc-form").forEach(form=>form.addEventListener("submit",submitReview));
 root.querySelectorAll("[data-delete-review]").forEach(button=>button.addEventListener("click",deleteReview));
}
async function submitReview(event){
 event.preventDefault();const form=event.currentTarget,button=form.querySelector('button[type="submit"]'),message=form.querySelector("[data-form-message]");
 const values=new FormData(form),staff=Number(values.get("staff_rating")),efficiency=Number(values.get("efficiency_rating")),product=Number(values.get("final_product_rating")),feedback=String(values.get("feedback")||"").trim();
 if(![staff,efficiency,product].every(v=>Number.isInteger(v)&&v>=1&&v<=5)){message.hidden=false;message.textContent="Please select a rating for all three criteria.";return}
 if(feedback.length<5||feedback.length>1000){message.hidden=false;message.textContent="Written feedback must be between 5 and 1,000 characters.";return}
 const metadata=currentUser.user_metadata||{};
 const reviewerName=String(metadata.global_name||metadata.full_name||metadata.name||metadata.user_name||metadata.preferred_username||"Botsy Client").slice(0,80);
 const candidate=String(metadata.avatar_url||metadata.picture||"");
 const avatarUrl=/^https:\/\/(cdn\.discordapp\.com|media\.discordapp\.net)\//i.test(candidate)?candidate:null;
 button.disabled=true;button.textContent="Publishing…";message.hidden=true;
 const {error}=await supabase.from("client_feedback").insert({
  order_id:form.dataset.orderId,client_user_id:currentUser.id,
  rating:Math.round((staff+efficiency+product)/3),comment:feedback,
  staff_rating:staff,efficiency_rating:efficiency,final_product_rating:product,feedback,
  service_name:String(form.dataset.serviceName||"Botsy Studios project").slice(0,120),
  reviewer_name:reviewerName,reviewer_avatar_url:avatarUrl
 });
 if(error){message.hidden=false;message.textContent=error.code==="23505"?"A review has already been submitted for this ticket.":"Your review could not be published. Please refresh and try again.";button.disabled=false;button.textContent="Publish review";return}
 await loadReviews();
}
async function deleteReview(event){
 const button=event.currentTarget,reviewId=button.dataset.deleteReview;
 if(!reviewId||!window.confirm("Delete your review? It will disappear from the public Reviews page, and this ticket will become eligible for another review."))return;
 button.disabled=true;button.textContent="Deleting…";
 const {data,error}=await supabase.from("client_feedback").delete().eq("id",reviewId).eq("client_user_id",currentUser.id).select("id");
 if(error||!data?.length){console.error("Review deletion failed",error);button.disabled=false;button.textContent="Delete my review";window.alert("The review could not be deleted. Please refresh and try again.");return}
 await loadReviews();
}
async function renderSession(user){
 currentUser=user;const name=user.user_metadata?.global_name||user.user_metadata?.full_name||user.user_metadata?.name||user.user_metadata?.user_name||"Discord client";
 userLabel.textContent="Signed in as "+name;accountBar.hidden=false;authPanel.hidden=true;
 try{await loadReviews()}catch(error){console.error("Review Centre could not load",error);root.innerHTML='<div class="rc-message rc-error">The Review Centre could not load your tickets. Please refresh the page and try again.</div>'}
}
async function init(){
 if(!config.url||!config.anonKey){showAuthError("The secure client connection is not configured yet.");return}
 const {createClient}=await import("https://esm.sh/@supabase/supabase-js@2");supabase=createClient(config.url,config.anonKey);
 document.getElementById("rc-login").addEventListener("click",async()=>{const {error}=await supabase.auth.signInWithOAuth({provider:"discord",options:{scopes:"identify",redirectTo:window.location.origin+window.location.pathname}});if(error)showAuthError(error.message)});
 document.getElementById("rc-signout").addEventListener("click",async()=>{await supabase.auth.signOut();window.location.reload()});
 const {data:{session},error}=await supabase.auth.getSession();if(error)showAuthError("Your sign-in session could not be checked. Please reload.");else if(session?.user)await renderSession(session.user);
 supabase.auth.onAuthStateChange((event,session)=>{if(event==="SIGNED_IN"&&session?.user)renderSession(session.user)});
}
init().catch(error=>{console.error(error);showAuthError("The Review Centre could not start. Please reload the page.")});
