from .common import ORIGIN, EnrolmentSpider, public_url


class CoursesSpider(EnrolmentSpider):
    name = "courses"
    start_urls = [f"{ORIGIN}/courses/"]

    def parse(self, response):
        links = response.css("a.semester-link")
        if not links:
            raise ValueError("Missing semester list")
        for link in links:
            semester = link.xpath("normalize-space(.)").get()
            if not semester:
                raise ValueError("Missing semester label")
            url = public_url(response, link.attrib["href"], "/courses/semester/")
            yield response.follow(url, callback=self.parse_semester(semester))
            if self.max_details is not None:
                break

    def parse_semester(self, semester):
        def parse(response):
            yield from self.listing_requests(response, semester)
        return parse
