package main

import (
	"net/http"
	"net/mail"
	"strings"
	"unicode/utf8"
)

type SiteInfo struct {
	Introduction string `json:"introduction"`
	Notice       string `json:"notice"`
	Contact      string `json:"contact"`
	Revision     int64  `json:"revision"`
}

func (a *App) siteInfo(w http.ResponseWriter, r *http.Request) {
	var info SiteInfo
	if err := a.db.QueryRow(`SELECT introduction,notice,contact,revision FROM site_info WHERE id=1`).Scan(&info.Introduction, &info.Notice, &info.Contact, &info.Revision); err != nil {
		fail(w, 500, "无法读取网站信息")
		return
	}
	send(w, 200, info)
}

func (a *App) updateSiteInfo(w http.ResponseWriter, r *http.Request) {
	if _, ok := a.admin(w, r); !ok {
		return
	}
	var info SiteInfo
	if !decode(w, r, &info) {
		return
	}
	info.Introduction = strings.TrimSpace(info.Introduction)
	info.Notice = strings.TrimSpace(info.Notice)
	info.Contact = strings.TrimSpace(info.Contact)
	if utf8.RuneCountInString(info.Introduction) > 120 || utf8.RuneCountInString(info.Notice) > 160 {
		fail(w, 400, "首页介绍最多 120 字，全站提示最多 160 字")
		return
	}
	if info.Contact != "" {
		addr, err := mail.ParseAddress(info.Contact)
		if err != nil || addr.Address != info.Contact || len(info.Contact) > 254 || strings.ContainsAny(info.Contact, "?#") {
			fail(w, 400, "请填写有效的联系邮箱")
			return
		}
	}
	result, err := a.db.Exec(`UPDATE site_info SET introduction=?,notice=?,contact=?,revision=revision+1 WHERE id=1 AND revision=?`, info.Introduction, info.Notice, info.Contact, info.Revision)
	if err != nil {
		fail(w, 500, "保存网站信息失败")
		return
	}
	changed, err := result.RowsAffected()
	if err != nil {
		fail(w, 500, "保存网站信息失败")
		return
	}
	if changed == 0 {
		fail(w, 409, "网站信息已变更，请重新载入后再编辑")
		return
	}
	info.Revision++
	send(w, 200, info)
}
