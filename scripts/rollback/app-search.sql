-- Undo of 20261226010000_app_search.sql. Header search then says that only apps and chats could be searched.
begin;
drop function if exists public.app_search(text);
drop function if exists app_private.search_line(text,text);
commit;
