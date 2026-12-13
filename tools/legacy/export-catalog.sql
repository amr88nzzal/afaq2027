-- يصدّر جامعات وتخصصات الموقع القديم JSON (انظر docs/guide/articles/seed-content.md)
select json_build_object(
  'universities', (select coalesce(json_agg(row_to_json(x)), '[]'::json) from (
    select u.id, c.code as country_code, u.name_ar, u.name_en, u.city_ar, u.city_en,
           u.details_ar, u.details_en, u.ranking, u.featured, u.website_url
    from universities u left join countries c on c.id = u.country_id order by u.id) x),
  'majors', (select coalesce(json_agg(row_to_json(m)), '[]'::json) from (
    select id, university_id, name_ar, name_en, category, degree_level, duration, annual_tuition
    from majors order by id) m));
