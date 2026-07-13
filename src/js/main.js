import $ from 'jquery';
import 'slick-carousel';

const $slider = $('.gallery__slider');

$slider.slick({
  slidesToShow: 1,
  slidesToScroll: 1,
  dots: true,
  arrows: true,
  draggable: false,
  swipe: true,
});

function pauseAll() {
  $slider.find('video').each(function () {
    this.pause();
  });
  $slider.find('.gallery__play').removeClass('gallery__play--hidden');
}

function playCurrent($slide) {
  const video = $slide.find('video')[0];
  const $btn = $slide.find('.gallery__play');
  if (video && $btn.length) {
    $btn.addClass('gallery__play--hidden');
    video.currentTime = 0;
    video.play().catch(function () {});
  }
}

$slider.on('beforeChange', function () {
  pauseAll();
});

$slider.on('afterChange', function (e, slick, currentSlide) {
  const $slide = $(slick.$slides[currentSlide]);
  playCurrent($slide);
});

$slider.on('click', '.gallery__play', function () {
  const video = $(this).siblings('video')[0];
  $(this).addClass('gallery__play--hidden');
  video.currentTime = 0;
  video.play().catch(function () {});
});

$slider.on('click', 'video', function () {
  const video = this;
  const $btn = $(this).siblings('.gallery__play');
  if (video.paused) {
    $btn.addClass('gallery__play--hidden');
    video.play().catch(function () {});
  } else {
    video.pause();
    $btn.removeClass('gallery__play--hidden');
  }
});
