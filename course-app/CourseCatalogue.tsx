import { useState, type MouseEvent, type ReactNode, type RefObject } from 'react';
import { ArrowRight, Search } from 'lucide-react';
import { CoverImage } from './CoverImage';
import { courseLocationUrl } from './course-location';
import type { CatalogueCourse } from './member-api';
import './catalogue.css';

const editorial: Record<string, { subject: string; title: string; summary: string }> = {
  'ai-in-robotics': { subject: 'Robotics', title: 'Artificial Intelligence in Robotics', summary: 'Explore robot geometry, control, learning, perception and planning through worked examples.' },
  'intro-to-robotics': { subject: 'Robotics', title: 'Introduction to Robotics', summary: 'Discover how robot joints, motors, sensors and control work together. Start with everyday observations.' },
  'robot-actuators': { subject: 'Robotics', title: 'Robot Actuators', summary: 'Size, build, drive and test a robot joint, and know when another actuator fits better.' },
  'sensors-for-robots': { subject: 'Robotics', title: 'Sensors for Robots', summary: 'Learn how robots feel heat, force, motion and light, and how far you can trust each reading.' },
  'ros2-for-robotics': { subject: 'Robotics', title: 'ROS 2 for Robotics', summary: 'Build robot software with ROS 2, from your first node to a robot that maps and navigates by itself.' },
  'computer-networking-for-robotics': { subject: 'Robotics', title: 'Computer Networking for Robotics', summary: 'Learn how robots talk, from the cable inside one rover to a whole fleet reporting to the cloud.' },
  'robotic-manipulation': { subject: 'Robotics', title: 'Robotic Manipulation', summary: 'Teach a robot arm to see objects in 3D, grasp them in clutter and learn new skills, with an autograded Python assignment in every module.' },
  'mobile-robots-reasoning': { subject: 'Robotics', title: 'Mobile Robots That Reason', summary: 'Teach a robot to localise, map and plan under uncertainty, on wheels and in the air, with an autograded Python assignment in every module.' },
  'dynamic-robots-1': { subject: 'Robotics', title: 'Dynamic Robots I', summary: 'Make robots move with physics: balance, swing up and land them with optimal control, MPC and proofs that they work, with an autograded Python assignment in every module.' },
  'dynamic-robots-2': { subject: 'Robotics', title: 'Dynamic Robots II', summary: 'Make robots walk, run and cope with the real world: legs and contact, noise and model error, and controllers learned from data, with an autograded Python assignment in every module.' },
  'computer-vision-1': { subject: 'Robotics', title: 'Computer Vision I', summary: 'Learn how a camera turns light into measurements: filters, frequencies, camera geometry, calibration, stereo and motion, with an autograded Python assignment in every module.' },
  'robot-estimation-1': { subject: 'Robotics', title: 'Robot Estimation I', summary: 'Teach a robot to know where it is: probability, Kalman and particle filters, sensor models and localisation, with an autograded Python assignment in every module.' },
  'robot-estimation-2': { subject: 'Robotics', title: 'Robot Estimation II', summary: 'Map the unknown while finding yourself in it, then act on what you do not know: EKF, graph and particle SLAM, ICP, and planning under uncertainty, with an autograded Python assignment in every module.' },
  'robot-mechanics-1': { subject: 'Robotics', title: 'Robot Mechanics I', summary: 'Describe a robot arm the way engineers do: rigid motions, screws, forward and inverse kinematics, Jacobians and singularities, with an autograded Python assignment in every module.' },
  'robot-mechanics-2': { subject: 'Robotics', title: 'Robot Mechanics II', summary: 'Make an arm and a mobile base move well: dynamics, motors, trajectories, motion planning, force control and contact, with an autograded Python assignment in every module.' },
  'computer-vision-2': { subject: 'Robotics', title: 'Computer Vision II', summary: 'Deep learning for robot vision, from backpropagation and CNNs to transformers, generative models, 3D, detection and promptable perception, with an autograded Python assignment in every module.' },
  'robots-real-world': { subject: 'Robotics', title: 'Robots in the Real World', summary: 'Everything around the robot that decides whether it works: design, teams, CAD and making, safety, studies with people and ethics, with lab-assessed builds of a walking robot and a mobile manipulator.' },
  'robot-image-processing': { subject: 'Robotics', title: 'Image Processing for Robots', summary: 'The practical toolkit between a camera and a gripper: colour rules, masks, regions, edges, shapes and measurement, ending in a lab that sorts and measures parts with an SO-101 arm.' },
  'sensor-fusion-tracking': { subject: 'Robotics', title: 'Sensor Fusion and Object Tracking', summary: 'Combine imperfect sensors into estimates a robot can trust, and detect and track the moving things around it, with an autograded Python assignment in every module.' },
  'robot-learning': { subject: 'Robotics', title: 'Robot Learning', summary: 'Teach robots from rewards and demonstrations: reinforcement, imitation and inverse learning, and getting learned behaviour onto a real robot safely, with an autograded Python assignment in every module.' },
  'optimal-control': { subject: 'Robotics', title: 'Optimal Control', summary: 'Plan and control robots optimally, from Pontryagin and direct methods to flat planning, MPC with guarantees, safety sets and adaptive control, with an autograded Python assignment in every module.' },
  'inside-an-llm': { subject: 'Computing', title: 'Inside an LLM', summary: 'Follow one question through a language model, from first token to finished answer.' },
  'modern-slam-1': { subject: 'Robotics', title: 'Modern SLAM I', summary: 'Build maps a robot can trust, from factor graphs to cameras, lidar, radar and legs.' },
  'modern-slam-2': { subject: 'Robotics', title: 'Modern SLAM II', summary: 'Maps that learn, move with the world and know what things are.' },
  'computation-structures': { subject: 'Computing', title: 'Computation Structures', summary: 'Follow the computer design hierarchy from logic gates to processors and memory.' },
  'embedded-firmware': { subject: 'Computing', title: 'Embedded Firmware Fundamentals', summary: 'Learn firmware, drivers, debugging, motor control and real-time systems.' },
  'operating-systems': { subject: 'Computing', title: 'Operating Systems', summary: 'See how one computer shares its processor, memory and disk among many programs.' },
  'maths-ai': { subject: 'Mathematics', title: 'Mathematics Foundations for AI', summary: 'Build foundations in linear algebra, calculus, probability and information theory.' },
  'pic-microcontrollers': { subject: 'Computing', title: 'PIC Microcontrollers', summary: 'Work through PIC pins, registers, instructions, timing and interrupts.' },
  'manual-lathe': { subject: 'Workshop', title: 'Manual Lathe', summary: 'Learn turning principles, workholding, measurement and process planning before supervised use.' },
  'manual-milling': { subject: 'Workshop', title: 'Manual Milling', summary: 'Understand tooling, workholding, cutting calculations, slots, holes and setup reasoning.' },
};
const featuredIds = ['ai-in-robotics', 'intro-to-robotics', 'robot-actuators'];
const subjects = ['All', 'Robotics', 'Computing', 'Mathematics', 'Workshop'];
const metadata = (course: CatalogueCourse) => editorial[course.id] ?? { subject: 'Other', title: course.title, summary: course.description };

export function CourseCatalogue<T extends CatalogueCourse>({ courses, onOpenCourse, headingRef, accessNotice }: {
  courses: T[];
  onOpenCourse?: (course: T) => void;
  headingRef?: RefObject<HTMLHeadingElement | null>;
  accessNotice?: ReactNode;
}) {
  const [query, setQuery] = useState('');
  const [subject, setSubject] = useState('All');
  const published = courses.filter((course, index) => courses.findIndex(item => item.id === course.id) === index);
  const featured = featuredIds.flatMap(id => published.filter(course => course.id === id));
  const hero = featured[0] ?? published[0];
  const visible = published.filter(course => {
    const item = metadata(course);
    return (subject === 'All' || item.subject === subject)
      && `${course.title} ${course.description} ${item.title} ${item.summary}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase());
  });
  function open(event: MouseEvent<HTMLAnchorElement>, course: T) {
    if (!onOpenCourse || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    onOpenCourse(course);
  }
  function card(course: T) {
    const item = metadata(course);
    const href = courseLocationUrl({ version: course.versionId, lessonId: null, myCourses: false });
    return <article className="catalogue-card" key={course.versionId}>
      <a className="catalogue-cover" href={href} onClick={event => open(event, course)} aria-label={`View ${course.title}`}><CoverImage url={course.coverUrl} className="catalogue-cover-image" sizes="(max-width: 700px) calc(100vw - 40px), (max-width: 1184px) 33vw, 358px" /></a>
      <div className="catalogue-card-body"><span className="catalogue-subject">{item.subject}</span><h3><a href={href} onClick={event => open(event, course)} title={course.title}>{item.title}</a></h3><p>{item.summary}</p>
        <span className="catalogue-size">{course.moduleCount} modules · {course.lessonCount} lessons</span>
        <div className="catalogue-card-bottom"><span>{course.accessTier === 'free' ? course.requiresVerifiedMembership ? 'Free · verified members' : 'Free course' : 'Course entitlement required'}</span><a className="catalogue-text-link" href={href} onClick={event => open(event, course)}>View course <ArrowRight aria-hidden="true" /></a></div>
      </div>
    </article>;
  }
  return <main className="course-catalogue wrap" id="main-content">
    <section className="catalogue-hero"><div><h1 ref={headingRef} tabIndex={-1}>Learn how intelligent machines work.</h1><p>Explore robotics, AI, computing and the craft of building physical systems.</p><a className="catalogue-button" href="#catalogue">Explore courses <ArrowRight aria-hidden="true" /></a></div>
      {hero ? <a className="catalogue-hero-cover" href={courseLocationUrl({ version: hero.versionId, lessonId: null, myCourses: false })} onClick={event => open(event, hero)}><CoverImage url={hero.coverUrl} className="catalogue-hero-image" sizes="(max-width: 700px) calc(100vw - 40px), 538px" eager /><span>{metadata(hero).title}<ArrowRight aria-hidden="true" /></span></a> : null}
    </section>
    {accessNotice}
    {featured.length ? <section className="catalogue-section" aria-labelledby="featured-heading"><div className="catalogue-section-title"><h2 id="featured-heading">Featured courses</h2><a className="catalogue-text-link" href="#catalogue">View all courses <ArrowRight aria-hidden="true" /></a></div><div className="catalogue-grid">{featured.map(card)}</div></section> : null}
    <section className="catalogue-section" id="catalogue" aria-labelledby="catalogue-heading"><div className="catalogue-section-title"><div><h2 id="catalogue-heading">Explore all courses</h2><p>Find a subject. Open a syllabus. Start with a sample lesson.</p></div><span className="catalogue-result-count" role="status">{visible.length} {visible.length === 1 ? 'course' : 'courses'}</span></div>
      <label className="catalogue-search"><Search aria-hidden="true" /><span className="sr-only">Search courses</span><input type="search" placeholder="What do you want to learn?" value={query} onChange={event => setQuery(event.target.value)} /></label>
      <div className="catalogue-filters" role="group" aria-label="Filter courses by subject">{[...subjects, ...(courses.some(course => !editorial[course.id]) ? ['Other'] : [])].map(value => <button key={value} aria-pressed={subject === value} onClick={() => setSubject(value)}>{value}</button>)}</div>
      <div className="catalogue-grid">{visible.map(card)}</div>
      {!visible.length ? <div className="catalogue-empty"><h3>{courses.length ? 'No courses match that search.' : 'No courses are published yet.'}</h3>{courses.length ? <><p>Try a different term or browse all subjects.</p><button className="catalogue-button" onClick={() => { setQuery(''); setSubject('All'); }}>Clear search</button></> : null}</div> : null}
    </section>
  </main>;
}
