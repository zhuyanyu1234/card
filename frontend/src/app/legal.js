/**
 * 用户协议浮窗：绑定登录弹窗与大厅页脚里的《用户协议》入口，打开条款弹窗。
 */

export function openTermsModal() {
  var e = document.getElementById("termsOverlay");
  !e ||
    ((e.hidden = !1),
    (e.style.display = "flex"),
    setTimeout(function () {
      let t = e.querySelector(".modal");
      t && (t.scrollTop = 0);
    }, 30));
}

export function closeTermsModal() {
  var e = document.getElementById("termsOverlay");
  e && ((e.hidden = !0), (e.style.display = "none"));
}

document.querySelectorAll("[data-open-terms]").forEach(function (e) {
  e.addEventListener("click", function (t) {
    (t && t.preventDefault(), openTermsModal());
  });
});
