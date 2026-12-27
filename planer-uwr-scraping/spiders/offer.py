from .common import ORIGIN, EnrolmentSpider


class OfferSpider(EnrolmentSpider):
    name = "offer"
    start_urls = [f"{ORIGIN}/offer/"]

    def parse(self, response):
        yield from self.listing_requests(response)
